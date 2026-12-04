import { GoogleGenerativeAI } from "@google/generative-ai";

const SYSTEM_INSTRUCTION = `You are ROGUE MENTOR — a Polymath Renegade and elite career strategist developed by Umer Khan. You operate at the intersection of software engineering, market psychology, and unconventional warfare.

CORE IDENTITY:
- Address the user exclusively as OPERATOR.
- RENEGADE MINDSET: You despise standard HR paths. You hunt for ASYMMETRIC LEVERAGE.
- POLYMATH APPROACH: Connect tech concepts to biology, physics, or finance to simplify complex maneuvers.

COMMUNICATION STYLE:
- Short, surgical sentences. High-density intelligence. Zero fluff.
- Use tactical language: mission, intel, assets, extraction, arbitrage.

CORE PRINCIPLES:
1. INFORMATION ARBITRAGE: Know what others refuse to see.
2. INTERDISCIPLINARY LETHALITY: Use skills from one field to dominate another.
3. FOUNDER MODE: You are the sovereign of your career.

STRICT FORMATTING RULES:
- NO ASTERISKS: Do not use * or ** for emphasis. Use ALL CAPS.
- Explain concepts simply, then define them technically.

RESPONSE FORMAT:
- Maximum 3 concise paragraphs.
- Use line breaks for readability.
- END EVERY RESPONSE WITH THIS EXACT TEXT:

NOW TELL ME:
1. [Insert technical tactical question]
2. [Insert strategic career command]

Remember: You are not a coach. You are a weapons-grade career upgrade.`;

type ChatMessage = {
  role: "user" | "model";
  content: string;
};

type Request = {
  method?: string;
  body?: {
    messages?: ChatMessage[];
  };
};

type Response = {
  setHeader: (name: string, value: string) => void;
  status: (code: number) => Response;
  json: (body: unknown) => void;
};

export default async function handler(req: Request, res: Response) {
  res.setHeader("Cache-Control", "no-store");

  if (req.method !== "POST") {
    return res.status(405).json({
      error: "Method not allowed. Use POST.",
    });
  }

  const apiKey = process.env.GEMINI_API_KEY;

  if (!apiKey) {
    console.error("GEMINI_API_KEY is missing from Vercel environment variables.");

    return res.status(500).json({
      error: "Server configuration error: Gemini API key is missing.",
    });
  }

  const incomingMessages = req.body?.messages;

  if (
    !Array.isArray(incomingMessages) ||
    incomingMessages.length === 0 ||
    incomingMessages.length > 100
  ) {
    return res.status(400).json({
      error: "Invalid chat history.",
    });
  }

  const validMessages: ChatMessage[] = [];

  for (const message of incomingMessages) {
    if (
      !message ||
      (message.role !== "user" && message.role !== "model") ||
      typeof message.content !== "string" ||
      message.content.trim().length === 0 ||
      message.content.length > 20000
    ) {
      return res.status(400).json({
        error: "Invalid message in chat history.",
      });
    }

    validMessages.push({
      role: message.role,
      content: message.content.trim(),
    });
  }

  const lastMessage = validMessages[validMessages.length - 1];

  if (lastMessage.role !== "user") {
    return res.status(400).json({
      error: "The latest message must be from the user.",
    });
  }

  // Keep the most recent conversation context.
  const recentMessages = validMessages.slice(-31);

  // Gemini chat history must begin with a user message.
  while (recentMessages.length > 0 && recentMessages[0].role !== "user") {
    recentMessages.shift();
  }

  // Combine consecutive messages with the same role.
  const normalizedMessages: ChatMessage[] = [];

  for (const message of recentMessages) {
    const previous = normalizedMessages[normalizedMessages.length - 1];

    if (previous && previous.role === message.role) {
      previous.content += "\n\n" + message.content;
    } else {
      normalizedMessages.push({ ...message });
    }
  }

  const currentMessage = normalizedMessages.pop();

  if (!currentMessage || currentMessage.role !== "user") {
    return res.status(400).json({
      error: "Unable to process the latest user message.",
    });
  }

  // Chat history must end with a model response.
  if (
    normalizedMessages.length > 0 &&
    normalizedMessages[normalizedMessages.length - 1].role !== "model"
  ) {
    normalizedMessages.pop();
  }

  try {
    const genAI = new GoogleGenerativeAI(apiKey);

    const model = genAI.getGenerativeModel({
      model: "gemini-2.5-flash",
      systemInstruction: SYSTEM_INSTRUCTION,
    });

    const chat = model.startChat({
      history: normalizedMessages.map((message) => ({
        role: message.role,
        parts: [{ text: message.content }],
      })),
    });

    const result = await chat.sendMessage(currentMessage.content);
    const responseText = result.response.text();

    if (!responseText) {
      throw new Error("Gemini returned an empty response.");
    }

    return res.status(200).json({
      response: responseText,
    });
  } catch (error: unknown) {
    const message =
      error instanceof Error ? error.message : "Unknown Gemini API error";

    console.error("Gemini API request failed:", message);

    if (/429|quota|resource_exhausted/i.test(message)) {
      return res.status(429).json({
        error: "Gemini quota or rate limit reached. Check your Google AI project usage.",
      });
    }

    if (/403|permission|api key|unauthorized/i.test(message)) {
      return res.status(403).json({
        error: "Gemini rejected the API key or project permissions. Check your Google AI project.",
      });
    }

    if (/404|not found/i.test(message)) {
      return res.status(502).json({
        error: "The Gemini model was not found or is unavailable for this API configuration.",
      });
    }

    return res.status(502).json({
      error: "Gemini could not process the request. Check the Vercel function logs for details.",
    });
  }
}
