import {
  PipelineState,
  PipelineStatus,
  ConsistencyLevel,
  PipelineConfig,
  DocumentChunk,
} from "../types";
import { checkRelevance, generateAnswer, verifyFact } from "./gemini";
import { tableLookup, rosterTotal } from "./roster";
import { browserReader, generateLocal, readDocuments } from "./reader";
import { numbersSupported, passages, retrieve } from "./evidence";

export async function runRAGPipeline(
  query: string,
  documents: DocumentChunk[],
  config: PipelineConfig,
  updateState: (partial: Partial<PipelineState>) => void,
  addLog: (msg: string, stage: string, data?: unknown) => void,
  active: () => boolean = () => true,
  loadReader = browserReader,
  generate = generateLocal,
) {
  const abstain = (reason: string) => {
    addLog(reason, "DECISION");
    updateState({
      status: PipelineStatus.COMPLETE,
      verificationStatus: "unavailable",
      verificationMessage: reason,
      generatedAnswer:
        "I couldn’t confirm an answer from the available documents.",
      evidence: [],
      factCheck: null,
    });
  };
  try {
    updateState({
      status: PipelineStatus.RETRIEVING,
      query,
      error: undefined,
      generatedAnswer: "",
      evidence: [],
      factCheck: null,
      verificationMessage: undefined,
      verificationStatus: undefined,
      retrievedChunks: [],
      filteredChunks: [],
    });
    const table = tableLookup(query, documents);
    if (table && "error" in table) return abstain(table.error);
    if (table && "answers" in table) {
      const {answers,source,heading,output,context,filter,literal,evidence} = table;
      const summary = table.matched + " matching rows for " + filter + " = " + literal +
        " across " + table.checked + " checked rows in " + source + ".";
      const chunks = evidence.map(p=>({...p,content:p.text,isRelevant:true,relevanceReasoning:summary}));
      addLog(summary,"RETRIEVAL");
      updateState({status:PipelineStatus.GENERATING,retrievedChunks:chunks,filteredChunks:chunks});
      if (!active()) return;
      // Never truncate a result to fit the local model's context or output budget.
      const prompt = "Return every distinct " + output.join(", ") + " in order, one per line.\nSource: " +
        source + "\nColumns: " + heading + "\nMatching records:\n" + context + "\nQuestion: " + query;
      const expected = answers.join("\n");
      const draft = prompt.length <= 1200 && expected.length <= 160 ?
        await generate(prompt).catch(()=>"") : "";
      if (!active()) return;
      const verified = draft.trim()===expected;
      addLog(verified ? "All generated values verified." : "Copied all matching cells from the source.","VERIFICATION");
      updateState({status:PipelineStatus.COMPLETE,generatedAnswer:verified ? draft.trim() : expected,
        verificationStatus:"counted",verificationMessage:summary,evidence});
      return;
    }
    const roster = rosterTotal(query, documents);
    if (roster && "error" in roster) return abstain(roster.error);
    if (roster && "count" in roster) {
      const chunks = roster.parts.map(doc => ({...doc, isRelevant:true,
        relevanceReasoning: "Included in the full table scan. Overlapping rows count once."}));
      const summary = roster.count + " unique identifiers across " + roster.rows +
        " consecutively numbered rows in " + roster.source + ".";
      addLog(summary, "RETRIEVAL");
      updateState({status:PipelineStatus.GENERATING, retrievedChunks:chunks, filteredChunks:chunks});
      if (!active()) return;
      const target = roster.label ?? String(roster.count);
      const instruction = roster.label
        ? "Copy the organization name exactly from the matching filename."
        : "Answer with the number only.";
      const draft = await generate(instruction + " Context: " + summary +
        " Column headings: " + roster.evidence.text + ". Question: " + query).catch(() => "");
      if (!active()) return;
      const proposed = draft.trim().replace(/\.$/, "");
      const agrees = proposed === target;
      addLog(agrees ? "Generated answer matches the roster evidence." :
        "Used the checked source value instead of the model draft.", "VERIFICATION");
      const value = agrees ? proposed : target;
      updateState({
        status: PipelineStatus.COMPLETE,
        generatedAnswer: roster.label ? value : value + " people listed in " + roster.source,
        verificationStatus: "counted",
        verificationMessage: (roster.label ? "The organization label comes from the filename. " : "") +
          "Verified " + roster.count + " distinct IDs across " + chunks.length +
          " chunks and checked serial numbers 1–" + roster.rows + "." +
          (roster.label ? "" : " The list does not confirm attendance."),
        evidence:[roster.evidence],
      });
      return;
    }
    const localMode = typeof window !== "undefined" && import.meta.env.VITE_LOCAL_EXCERPTS === "true";
    const candidates = retrieve(query, documents, localMode ? 32 : 8);
    addLog(`Retrieved ${candidates.length} matching chunks.`, "RETRIEVAL");
    updateState({
      status: PipelineStatus.FILTERING,
      retrievedChunks: candidates,
    });
    if (!documents.length) return abstain("No files are available. Add a document or enable personal search.");
    if (!candidates.length) return abstain("No matching passages were found.");

    const local = async (failure: {isBlocked?: boolean}) => {
      if (failure.isBlocked) return abstain("The model returned no usable content.");
      if (!active()) return;

      addLog("Loading the document reader on this device…", "FILTERING");
      const read = await loadReader();
      if (!active()) return;
      addLog("Reading matching passages and filenames…", "FILTERING");
      const match = await readDocuments(query, candidates, read, config.minConsistencyScore, active);
      if (!active()) return;
      const reviewed = candidates.map(doc => ({
        ...doc,
        isRelevant: doc.id === match?.evidence.id,
        relevanceReasoning: doc.id === match?.evidence.id
          ? "The reader selected text from this source."
          : "No unique answer selected from this passage.",
      }));
      updateState({
        retrievedChunks: reviewed,
        filteredChunks: reviewed.filter(doc => doc.isRelevant),
        status: PipelineStatus.GENERATING,
      });
      if (!match) return abstain("No clear answer was supported by the files. Try a more specific question.");
      addLog("Generating from the selected file context with FLAN-T5…", "GENERATION");
      const prompt = "Answer the question based on the context. Context: " +
        match.context + " Question: " + query + (query.endsWith("?") ? "" : "?");
      const draft = (await generate(prompt)).trim();
      if (!active()) return;
      updateState({status: PipelineStatus.VERIFYING});
      // Preserve bounds, negations and named entities. Never show an unsupported draft.
      const normalize = (text: string) => text.trim().replace(/[.]$/, "").toLowerCase();
      const agrees = !!draft && normalize(draft) === normalize(match.answer);
      addLog(agrees ? "Generated answer agrees with the source selection."
        : "Draft did not match the reader. Showing cited source text only.", "VERIFICATION");
      updateState({
        status: PipelineStatus.COMPLETE,
        verificationStatus: agrees ? "grounded" : "heuristic",
        verificationMessage: (agrees ? "Generated locally and matched against " :
          "The draft could not be confirmed. Showing text from ") +
          (match.fromTitle ? "the uploaded filename." : "the cited passage."),
        generatedAnswer: agrees && !match.fromTitle ? draft : match.answer,
        evidence: [match.evidence],
      });
    };

    if (localMode)
      return await local({});

    const reviewed: DocumentChunk[] = [];
    for (const doc of candidates) {
      if (!active()) return;
      const result = await checkRelevance(
        JSON.stringify({ source: doc.source, text: doc.content }),
        query,
        config.relevanceAgent,
      );
      if ("error" in result) return await local(result);
      reviewed.push({
        ...doc,
        isRelevant: result.isRelevant,
        relevanceReasoning: result.reasoning,
      });
      addLog(
        `${doc.source} — ${result.isRelevant ? "kept" : "skipped"}`,
        "FILTERING",
      );
    }
    const relevant = reviewed.filter((d) => d.isRelevant);
    updateState({ retrievedChunks: reviewed, filteredChunks: relevant });
    if (!relevant.length)
      return abstain("No passage directly addresses this question.");

    updateState({ status: PipelineStatus.GENERATING });
    const pool = passages(relevant);
    if (!active()) return;
    const draft = await generateAnswer(pool, query, config.generatorAgent);
    if ("error" in draft) return await local(draft);
    const evidence = [...new Set(draft.citations)].map((n) => pool[n - 1]);
    if (
      !draft.answer.trim() ||
      !evidence.length ||
      evidence.some((p) => !p) ||
      !numbersSupported(draft.answer, evidence)
    )
      return abstain(
        "The draft lacked valid citations or contained unsupported numbers.",
      );

    updateState({ status: PipelineStatus.VERIFYING });
    addLog(
      "Checking the answer against the question and cited passages.",
      "VERIFICATION",
    );
    if (!active()) return;
    const result = await verifyFact(
      candidates.map((c) => c.content),
      query,
      draft.answer,
      evidence,
      config.factCheckAgent,
    );
    if ("error" in result) return await local(result);
    const { score, hallucinationDetected, reasoning } = result;
    if (hallucinationDetected || score < config.minConsistencyScore)
      return abstain(
        hallucinationDetected
          ? "The verifier flagged unsupported claims."
          : "The answer fell below the configured consistency threshold.",
      );
    addLog("Citations and verification passed.", "DECISION");
    updateState({
      status: PipelineStatus.COMPLETE,
      generatedAnswer: draft.answer,
      evidence,
      verificationStatus: "verified",
      factCheck: {
        score,
        hallucinationDetected,
        reasoning,
        consistencyLevel:
          score >= 0.8
            ? ConsistencyLevel.HIGH
            : score >= 0.5
              ? ConsistencyLevel.MEDIUM
              : ConsistencyLevel.LOW,
      },
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    addLog(message, "ERROR");
    updateState({ status: PipelineStatus.ERROR, error: message });
  }
}
