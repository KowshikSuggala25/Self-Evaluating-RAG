import { DocumentChunk, MockKnowledgeBase } from './types';

export const GEMINI_MODEL_FAST = "gemini-2.5-flash";

// Simulated Knowledge Base: "Project Chronos" (A fictional temporal mechanics experiment)
// We use fictional data to easily prove that the LLM isn't using external training data (hallucinating)
// vs actually retrieving our context.
export const KNOWLEDGE_BASE: MockKnowledgeBase = {
  documents: [
    {
      id: "DOC-001",
      source: "Chronos Protocol v1.2",
      content: "The Chronos Core utilizes a stabilized singularity contained within a Niobium-Titanium alloy lattice. Operating temperature must be maintained below 3 Kelvin."
    },
    {
      id: "DOC-002",
      source: "Safety Guidelines",
      content: "Class 4 temporal displacement hazards occur when the field variance exceeds 0.04%. Personnel must wear localized reality anchors (LRA) at all times within the containment zone."
    },
    {
      id: "DOC-003",
      source: "Incident Report 7-A",
      content: "On Cycle 440, Dr. Aris attempted to bypass the failsafe. The resulting paradox wave caused a localized reversal of entropy in Sector 4, turning coffee back into beans."
    },
    {
      id: "DOC-004",
      source: "Project Funding",
      content: "Project Chronos is funded exclusively by the Global Science Directorate under Grant 99-X. Private equity investment is strictly prohibited by the Temporal Ethics Board."
    },
    {
      id: "DOC-005",
      source: "Maintenance Logs",
      content: "The flux capacitor jokes are discouraged. The primary cooling loops use liquid helium, not water. Weekly recalibration of the event horizon sensors is mandatory."
    },
    {
      id: "DOC-006",
      source: "Legacy Systems",
      content: "The previous iteration, Project Kairos, failed due to unstable tachyonic emissions. All Kairos hardware was incinerated in 2042."
    }
  ]
};

export const INITIAL_SUGGESTIONS = [
  "What is the operating temperature of the Chronos Core?",
  "Who funds Project Chronos?",
  "What happened in Incident 7-A?",
  "Can I use water for cooling?",
  "Who is Elon Musk? (Irrelevant/External)",
];