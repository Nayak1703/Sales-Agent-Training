/**
 * Canned refusal templates. We use these instead of asking the LLM to say
 * "I don't know" because:
 *   1) it's free (no API call),
 *   2) the wording stays consistent across thousands of conversations,
 *   3) the LLM can't accidentally hallucinate when the gate fires.
 */
export type Language = "en" | "hinglish" | "deva-hindi";

export const REFUSALS: Record<Language, string> = {
  en: "Sorry, I don't have that information yet. Please check your training material or ask your supervisor.",
  hinglish:
    "Sorry, mere paas iske baare mein info nahi hai abhi. Apne training material check kariye ya supervisor se poochiye.",
  "deva-hindi":
    "माफ़ कीजिए, अभी मेरे पास इसकी जानकारी नहीं है। कृपया अपना ट्रेनिंग मटेरियल देखें या सुपरवाइज़र से पूछें।",
};

/** Friendly small-talk replies, also in three scripts. */
export const SMALLTALK: Record<Language, string> = {
  en: "Hi! Ask me anything about your Motorola training material — product specs, demo flow, customer objections.",
  hinglish:
    "Hi! Apna Motorola training se related koi bhi sawaal pooch sakte hain — specs, demo, customer ke objections, kuch bhi.",
  "deva-hindi":
    "नमस्ते! अपने मोटोरोला ट्रेनिंग से जुड़ा कोई भी सवाल पूछिए — स्पेक्स, डेमो, या ग्राहक के सवाल।",
};
