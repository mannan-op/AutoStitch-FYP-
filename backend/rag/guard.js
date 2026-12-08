const IN_DOMAIN = /\b(stitch|stitches|dress|cloth|clothes|clothing|shirt|kurta|suit|fabric|try[\s-]?on|vto|boutique|tailor|custom|bid|order|track|price|pkr|wedding|party|eid|lawn|silk|chiffon|velvet|organza|size|fit|return|refund|exchange|shipping|delivery|payment|checkout|installment|instalment|catalogue|catalog|faq|privacy|terms|store|stores|alter|measurement|wallet|cod)\b/i;

const OFF_TOPIC = [
  /\b(python|javascript|coding|function|algorithm|react|node|sql|html|css|bug|syntax)\b/i,
  /\b(solve|math|equation|calculate|derivative|integral|geometry|algebra)\b/i,
  /\b(capital of|who is the president|prime minister|politics|war|election)\b/i,
  /\b(weather in|recipe for|cook|calories|diet|workout|car|football|cricket score)\b/i,
  /\b(write a poem|write code|translate to french|who founded)\b/i,
];

function isGreeting(message) {
  return /^(hi|hello|hey|salam|salaam|assalam(?:u alaikum)?|aoa|good\s+(morning|afternoon|evening))[!.?\s]*$/i
    .test(String(message || '').trim());
}

function isOutOfDomain(message) {
  const lower = String(message || '').toLowerCase().trim();
  if (!lower) return false;
  if (IN_DOMAIN.test(lower)) return false;
  return OFF_TOPIC.some((pattern) => pattern.test(lower));
}

const OUT_OF_DOMAIN_RESPONSE =
  "I am Stitchie, the dedicated fashion concierge exclusively for Auto Stitch. I can only assist you with questions regarding our collections, custom tailoring, virtual try-on, boutique orders, and platform features. How can I help you with your wardrobe or order today?";

const GREETING_RESPONSE =
  "Hello! I'm Stitchie, your personal fashion concierge exclusively for Auto Stitch. Whether you're exploring luxury pret in our Catalogue, trying on clothes in our Virtual Try-On Studio, or getting bespoke bids from top boutiques, how can I assist you today?";

module.exports = {
  isGreeting,
  isOutOfDomain,
  OUT_OF_DOMAIN_RESPONSE,
  GREETING_RESPONSE,
};
