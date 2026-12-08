/**
 * Canonical passages for the chatbot. Where the site contradicted itself,
 * this file follows the more specific page or the checkout code.
 * See docs/rag-plan.md for the reconciliation notes.
 *
 * Payments follow checkout, not the old FAQ: COD is real, the card form is a
 * format check only (frontend/src/utils/dummyCard.js), and installments are
 * four Stripe parts (orderController), not a 2- or 3-stage plan.
 * Returns follow Returns.jsx: 14 days, altered/custom items are final sale,
 * refunds can take up to 21 business days. There is no alteration window.
 */

function chunk(key, source, title, url, text) {
  return { key, source, title, url, text: text.replace(/\n{3,}/g, '\n\n').trim() };
}

function platformChunks() {
  return [
    chunk(
      'platform:overview',
      'platform',
      'What Auto Stitch is',
      '/catalogue',
      `Auto Stitch is a Pakistan fashion marketplace for prêt, formal wear, bridal clothes, and custom tailoring.
Customers browse the catalogue, open a product page, use the virtual try-on studio, and request bespoke work from approved boutiques.
Paths: catalogue /catalogue, a product /products/:id, boutiques /boutiques, contact /contact.`
    ),
    chunk(
      'platform:try-on',
      'platform',
      'Virtual try-on',
      '/try-on',
      `The Virtual Try-On Studio is at /try-on. A signed-in customer uploads a photo and previews a garment.
Fit styles are Tailored, Relaxed, and Slim. The studio has a before/after comparison and an image download.
Try-on photos are used to make the preview. They are not part of the public catalogue. Virtual try-on requires an account.`
    ),
    chunk(
      'platform:customize',
      'platform',
      'Custom tailoring and bids',
      '/customize',
      `Customization at /customize is for bespoke garments. The customer describes the design, can mark the neckline, sleeves, hemline, embroidery, and collar, adds body measurements and a budget in PKR, and can upload up to 5 inspiration photos.
Approved boutiques place bids with a price and a delivery time. The customer compares bids at /bids and accepts one. Accepting a bid creates the order.
A custom-stitched order cannot be amended once the boutique has started processing.`
    ),
    chunk(
      'platform:payments',
      'platform',
      'Payments',
      '/checkout',
      `Checkout payments. Cash on Delivery (COD) is available and is paid when the order arrives. Auto Stitch does not accept JazzCash or EasyPaisa.
The credit or debit card form only checks the number, expiry, and CVC in the browser. The card is not sent to Stripe or any other gateway and the card number is not stored.
Pay in 4 interest-free installments uses Stripe when Stripe is configured: four equal parts, the first at checkout and the later parts about every 14 days. If Stripe is not configured, installment checkout is unavailable and the customer should use Cash on Delivery.
Path: /checkout.`
    ),
    chunk(
      'platform:shipping',
      'platform',
      'Shipping',
      '/shipping',
      `Shipping inside Pakistan is free when the order total is over PKR 5000. An order of PKR 5000 or less has a delivery fee of PKR 250. That fee is what checkout charges.
The shipping page says standard delivery inside Pakistan takes 3 to 5 business days. Ready-to-wear orders are typically dispatched in 1 to 3 business days. Items from different boutiques in one checkout may arrive as separate parcels. A signature is required on delivery. Domestic GST is included in the order total.
Track an order at /track, or open /orders when signed in.`
    ),
    chunk(
      'policy:returns',
      'policy',
      'Returns',
      '/returns',
      `Return policy. Ready-to-wear items can be returned within 14 days of delivery if they are unused, unworn, unwashed, unaltered, and undamaged, with the original tags, accessories, and packaging.
Custom-stitched, personalized, altered, and vintage jewelry items are final sale. They cannot be returned or exchanged. Auto Stitch does not offer an alteration window: once a garment has been altered it is final sale.
Returns are accepted at Auto Stitch's discretion. A return that fails these conditions can be refused, or a fee can be deducted for cleaning, repair, or packaging.
Start a return from /contact. After the return is inspected, the refund can take up to 21 business days.`
    ),
    chunk(
      'faq:defects',
      'faq',
      'Defects and garment care',
      '/faq',
      `Manufacturing defects should be reported within 3 days of delivery. This defect notice is separate from the 14-day return window for unworn ready-to-wear.
Care instructions are on the product listing and on the garment label. Delicate embroidered or formal pieces should be dry cleaned.`
    ),
    chunk(
      'faq:orders',
      'faq',
      'Changing an order',
      '/faq',
      `A ready-to-wear order can be amended only within 24 hours of placement. A custom-stitched order cannot be amended once the boutique has begun processing.
A sold-out product can be saved to the wishlist. The customer is emailed when the boutique restocks it.`
    ),
    chunk(
      'faq:contact',
      'faq',
      'Contact',
      '/contact',
      `Client services can be reached at autostitchsecurity@gmail.com, Monday through Friday, excluding major holidays.
The contact form is at /contact. Questions about terms or privacy use the same email.`
    ),
    chunk(
      'policy:privacy',
      'policy',
      'Privacy',
      '/privacy',
      `Auto Stitch collects the name, email, phone, shipping address, and payment details a customer submits, and uses them to fulfill orders, give support, and improve the service.
Personal information is not sold. Payment data is handled by the payment processor used at checkout. The services are not for children under 16.
Customers can ask to access, correct, or delete their information, or opt out of marketing, by emailing autostitchsecurity@gmail.com. The privacy policy effective date is 23 April 2026.
Virtual try-on photos are used to generate the preview.`
    ),
    chunk(
      'policy:terms',
      'policy',
      'Terms',
      '/terms',
      `Using Auto Stitch means accepting the terms of service. A customer should be the age of majority in their province.
Auto Stitch may refuse or cancel an order. Prices can change without notice. Colors on a screen can differ from the garment.
Refunds and exchanges follow the returns page at /returns. Terms questions go to autostitchsecurity@gmail.com.`
    ),
    chunk(
      'size:women',
      'size',
      "Women's size guide",
      '/size-guide',
      `Women's clothing size guide (body measurements).
France 34, Europe XS (extra small), US 0-4, chest 78-82 cm, waist 58-62 cm, hip 84-88 cm.
France 36, Europe S (small), US 4-6, chest 82-86 cm, waist 62-66 cm, hip 88-92 cm.
France 38, Europe M (medium), US 6-8, chest 86-90 cm, waist 66-70 cm, hip 92-96 cm.
France 40, Europe L (large), US 8, chest 90-94 cm, waist 70-74 cm, hip 96-100 cm.
France 42, Europe XL (extra large), US 10, chest 94-98 cm, waist 74-78 cm, hip 100-104 cm.
If a customer is unsure of the size, they can use virtual try-on at /try-on.`
    ),
    chunk(
      'platform:catalogue',
      'platform',
      'Catalogue',
      '/catalogue',
      `The catalogue at /catalogue lists approved, active ready-to-wear from partner boutiques. Shoppers can filter by category, occasion, and price.
A product page shows the price in PKR, stock, sizes, and reviews. Only approved active products are for sale.
Product names, boutique names, and prices in an answer must come from retrieved product records. Do not assume a designer is on the platform unless a retrieved product or boutique says so.`
    ),
    chunk(
      'platform:chat',
      'platform',
      'Messages with a boutique',
      '/chat',
      `A signed-in customer can message a boutique at /chat. A boutique may send a price quote in that chat. Accepting a quote can create an order.
That boutique chat is separate from Stitchie, the assistant on every page.`
    ),
  ];
}

module.exports = { platformChunks };
