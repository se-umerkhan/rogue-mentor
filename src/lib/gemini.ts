type ChatMessage = {
  role: "user" | "model";
  content: string;
};

export const getGeminiResponse = async (
  messages: ChatMessage[]
): Promise<string> => {
  const response = await fetch("/api/chat", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ messages }),
  });

  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw new Error(
      data?.error || `Gemini request failed with status ${response.status}.`
    );
  }

  if (typeof data.response !== "string" || !data.response.trim()) {
    throw new Error("Gemini returned an empty response.");
  }

  return data.response;
};
