import { GoogleGenAI, Type } from '@google/genai';
import type { DocumentMessageRecord, DocumentRecord } from './db.ts';

export interface DocumentAnalysisResult {
  executiveSummary: string;
  documentCategory: string;
  jurisdictionOrScope: string;
  overallRiskLevel: 'Low' | 'Medium' | 'High' | 'Critical';
  parties: string[];
  keyDatesAndDeadlines: Array<{
    label: string;
    dateOrTerm: string;
    importance: string;
  }>;
  riskFindings: Array<{
    id: string;
    title: string;
    severity: 'High' | 'Medium' | 'Low';
    clauseReference: string;
    explanation: string;
    mitigation: string;
  }>;
  obligations: Array<{
    party: string;
    obligation: string;
    triggerOrCadence: string;
  }>;
  missingProtections: string[];
}

const MODEL_NAME = 'gemini-4-hydrogen';

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new Error(
      'GEMINI_API_KEY is not configured. Open Settings > Secrets in AI Studio to attach your Gemini API key.'
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function buildDocumentParts(doc: DocumentRecord, promptText: string) {
  const parts: Array<
    | { text: string }
    | {
        inlineData: {
          mimeType: string;
          data: string;
        };
      }
  > = [];

  if (doc.raw_base64 && (doc.mime_type === 'application/pdf' || doc.mime_type.startsWith('image/'))) {
    parts.push({
      inlineData: {
        mimeType: doc.mime_type,
        data: doc.raw_base64,
      },
    });
  }

  const trimmedText = doc.content_text.trim();
  if (trimmedText.length > 0) {
    parts.push({
      text: `DOCUMENT TITLE: ${doc.title}\nFILENAME: ${doc.filename}\nDOCUMENT TYPE: ${doc.doc_type}\n\nDOCUMENT CONTENT:\n${trimmedText.slice(0, 120000)}`,
    });
  } else {
    parts.push({
      text: `DOCUMENT TITLE: ${doc.title}\nFILENAME: ${doc.filename}\nDOCUMENT TYPE: ${doc.doc_type}`,
    });
  }

  parts.push({ text: promptText });
  return parts;
}

export async function analyzeDocumentWithGemini(doc: DocumentRecord): Promise<DocumentAnalysisResult> {
  const ai = getGeminiClient();

  const prompt =
    'Analyze the provided legal, regulatory, compliance, or business document thoroughly. ' +
    'Extract an executive summary, classification, governing jurisdiction or scope, overall risk level, ' +
    'named parties, key dates/deadlines, specific clause-level risk findings with suggested redlines/mitigations, ' +
    'material obligations, and missing standard protections. Be precise and ground every claim in the document text.';

  const response = await ai.models.generateContent({
    model: MODEL_NAME,
    contents: {
      parts: buildDocumentParts(doc, prompt),
    },
    config: {
      systemInstruction:
        'You are Fire Counsel, an enterprise legal and compliance document intelligence engine. ' +
        'Produce accurate, grounded, structured legal and operational risk analyses without inventing clauses not present in the source document.',
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          executiveSummary: {
            type: Type.STRING,
            description: 'Concise 2-4 sentence executive overview of the document and primary exposure.',
          },
          documentCategory: {
            type: Type.STRING,
            description: 'Specific classification (e.g., Master Services Agreement, NDA, Policy, Lease).',
          },
          jurisdictionOrScope: {
            type: Type.STRING,
            description: 'Governing law, venue, or operational scope stated in the document.',
          },
          overallRiskLevel: {
            type: Type.STRING,
            description: 'One of: Low, Medium, High, Critical.',
          },
          parties: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
            description: 'Parties, entities, or stakeholders bound by the document.',
          },
          keyDatesAndDeadlines: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                label: { type: Type.STRING },
                dateOrTerm: { type: Type.STRING },
                importance: { type: Type.STRING },
              },
              required: ['label', 'dateOrTerm', 'importance'],
            },
          },
          riskFindings: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                id: { type: Type.STRING },
                title: { type: Type.STRING },
                severity: { type: Type.STRING, description: 'High, Medium, or Low' },
                clauseReference: { type: Type.STRING },
                explanation: { type: Type.STRING },
                mitigation: { type: Type.STRING },
              },
              required: ['id', 'title', 'severity', 'clauseReference', 'explanation', 'mitigation'],
            },
          },
          obligations: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                party: { type: Type.STRING },
                obligation: { type: Type.STRING },
                triggerOrCadence: { type: Type.STRING },
              },
              required: ['party', 'obligation', 'triggerOrCadence'],
            },
          },
          missingProtections: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
            description: 'Standard clauses or safeguards absent from this document.',
          },
        },
        required: [
          'executiveSummary',
          'documentCategory',
          'jurisdictionOrScope',
          'overallRiskLevel',
          'parties',
          'keyDatesAndDeadlines',
          'riskFindings',
          'obligations',
          'missingProtections',
        ],
      },
    },
  });

  const rawText = (response.text ?? '').trim();
  if (!rawText) {
    throw new Error('The document intelligence model returned an empty analysis response.');
  }

  const parsed = JSON.parse(rawText) as DocumentAnalysisResult;
  const normalizedRisk = ['Low', 'Medium', 'High', 'Critical'].includes(parsed.overallRiskLevel)
    ? parsed.overallRiskLevel
    : 'Medium';

  return {
    ...parsed,
    overallRiskLevel: normalizedRisk,
    parties: Array.isArray(parsed.parties) ? parsed.parties : [],
    keyDatesAndDeadlines: Array.isArray(parsed.keyDatesAndDeadlines) ? parsed.keyDatesAndDeadlines : [],
    riskFindings: Array.isArray(parsed.riskFindings) ? parsed.riskFindings : [],
    obligations: Array.isArray(parsed.obligations) ? parsed.obligations : [],
    missingProtections: Array.isArray(parsed.missingProtections) ? parsed.missingProtections : [],
  };
}

export async function askDocumentCounsel(
  doc: DocumentRecord,
  history: DocumentMessageRecord[],
  question: string
): Promise<string> {
  const ai = getGeminiClient();

  const recentHistory = history
    .slice(-10)
    .map((msg) => `${msg.role === 'user' ? 'Counsel/User' : 'Fire Counsel'}: ${msg.content}`)
    .join('\n\n');

  const prompt =
    (recentHistory ? `CONVERSATION SO FAR:\n${recentHistory}\n\n` : '') +
    `CURRENT QUESTION:\n${question}\n\n` +
    'Answer clearly and concisely, citing exact section numbers or clause language from the document wherever available. ' +
    'If the document is silent on a point, state that explicitly.';

  const response = await ai.models.generateContent({
    model: MODEL_NAME,
    contents: {
      parts: buildDocumentParts(doc, prompt),
    },
    config: {
      systemInstruction:
        'You are Fire Counsel, a senior legal and compliance document intelligence assistant. ' +
        'Ground every answer strictly in the provided document. Include a brief note when information is absent from the text.',
    },
  });

  const answer = (response.text ?? '').trim();
  if (!answer) {
    throw new Error('No response was generated for this question.');
  }
  return answer;
}
