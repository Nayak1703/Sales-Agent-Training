/**
 * Canned refusal templates. We use these instead of asking the LLM to say
 * "I don't know" because:
 *   1) it's free (no API call),
 *   2) the wording stays consistent across thousands of conversations,
 *   3) the LLM can't accidentally hallucinate when the gate fires.
 */
export type Language = "en" | "hinglish" | "deva-hindi";

export const REFUSALS: Record<Language, string> = {
  en: "I don't have that in the training material I've been given. I can only help with the Motorola products covered in your training — try asking about a specific feature, spec, demo flow, or customer objection.",
  hinglish:
    "Iske baare mein training material mein info nahi hai. Main sirf un Motorola products ke baare mein madad kar sakta hoon jo aapki training mein hain — kisi feature, spec, demo, ya customer objection ke baare mein poochiye.",
  "deva-hindi":
    "यह जानकारी मेरे प्रशिक्षण सामग्री में नहीं है। मैं केवल आपकी ट्रेनिंग में शामिल मोटोरोला उत्पादों के बारे में मदद कर सकता हूँ — किसी फ़ीचर, स्पेक, डेमो या ग्राहक की आपत्ति के बारे में पूछिए।",
};

/** Friendly small-talk replies, also in three scripts. Always nudge back
 *  toward product questions so the agent doesn't get stuck chatting. */
export const SMALLTALK: Record<Language, string> = {
  en: "Hey 👋 — I'm your Motorola sales-floor assistant. Ask me anything from your training: product specs, how to demo a feature, or how to reply when a customer raises an objection. What do you want to know?",
  hinglish:
    "Hey 👋 — main aapka Motorola sales assistant hoon. Apni training se kuch bhi pooch sakte hain: kisi product ke specs, demo kaise karna hai, ya customer ke kisi objection ka jawab kya doon. Kya jaanna hai?",
  "deva-hindi":
    "नमस्ते 👋 — मैं आपका मोटोरोला बिक्री सहायक हूँ। अपनी ट्रेनिंग से कुछ भी पूछिए: किसी प्रोडक्ट के स्पेक्स, डेमो कैसे करें, या ग्राहक की किसी आपत्ति का जवाब क्या दें। क्या जानना है?",
};
