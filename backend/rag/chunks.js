const { DEFAULT_STORES } = require('../data/defaultStores');

function formatPkr(amount) {
  const value = Number(amount);
  if (!Number.isFinite(value)) return 'PKR 0';
  return `PKR ${value.toLocaleString('en-US')}`;
}

function redactSensitive(text) {
  return String(text || '')
    .replace(/\b[A-Z]{2}\d{2}[A-Z0-9]{10,30}\b/g, '[redacted]')
    .replace(/\b\d{5}-\d{7}-\d\b/g, '[redacted]')
    .replace(/\b\d{13}\b/g, '[redacted]');
}

function slugify(value) {
  const slug = String(value || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
  return slug || 'store';
}

function buildProductChunk(product, boutiqueName) {
  if (!product || !product._id || !product.name) return null;
  if (product.status !== 'approved' || product.isActive === false) return null;

  const id = String(product._id);
  const price = Number(product.price);
  const discount = Number(product.discountPrice);
  const priceLine = discount > 0 && Number.isFinite(price) && discount < price
    ? `Price: ${formatPkr(discount)} (was ${formatPkr(price)})`
    : `Price: ${formatPkr(price)}`;
  const stock = Number(product.stock);
  let stockLine = '';
  if (Number.isFinite(stock)) {
    stockLine = stock > 0 ? `Stock: ${stock} available` : 'Stock: out of stock';
  }
  const colors = Array.isArray(product.colors) ? product.colors.filter(Boolean) : [];
  const sizes = Array.isArray(product.sizes) ? product.sizes.filter(Boolean) : [];
  const tags = Array.isArray(product.tags) ? product.tags.filter(Boolean) : [];
  const description = redactSensitive(product.description || '').slice(0, 700);

  const lines = [
    `Product: ${product.name}`,
    boutiqueName ? `Boutique: ${boutiqueName}` : 'Boutique: Auto Stitch partner',
    product.category ? `Category: ${product.category}` : '',
    product.subCategory ? `Subcategory: ${product.subCategory}` : '',
    priceLine,
    product.material ? `Material: ${product.material}` : '',
    colors.length ? `Colors: ${colors.join(', ')}` : '',
    sizes.length ? `Sizes: ${sizes.join(', ')}` : '',
    tags.length ? `Tags: ${tags.join(', ')}` : '',
    stockLine,
    `Virtual try-on: ${product.tryOnEnabled === false ? 'not enabled' : 'enabled'}`,
    description ? `Description: ${description}` : '',
  ].filter(Boolean);

  return {
    key: `product:${id}`,
    source: 'product',
    title: product.name,
    text: lines.join('\n'),
    url: `/products/${id}`,
  };
}

function buildBoutiqueChunk(boutique) {
  if (!boutique || !boutique._id || !boutique.name) return null;
  if (boutique.isApproved !== true || boutique.isActive === false) return null;

  const city = boutique.address?.city || '';
  const province = boutique.address?.province || '';
  const categories = Array.isArray(boutique.category) ? boutique.category.filter(Boolean).join(', ') : '';
  const about = redactSensitive(boutique.description || '').slice(0, 700);
  const reputation = Number(boutique.reputationScore);
  const lines = [
    `Boutique: ${boutique.name}`,
    about ? `About: ${about}` : '',
    categories ? `Categories: ${categories}` : '',
    (city || province) ? `Location: ${[city, province].filter(Boolean).join(', ')}` : '',
    reputation > 0 ? `Reputation: ${reputation} out of 5` : '',
    'This is an approved Auto Stitch partner boutique.',
  ].filter(Boolean);

  return {
    key: `boutique:${boutique._id}`,
    source: 'boutique',
    title: boutique.name,
    text: lines.join('\n'),
    url: `/boutiques/${boutique._id}`,
  };
}

function buildStoreChunk(store) {
  if (!store || store.isActive === false || !store.name) return null;
  const city = store.city || '';
  const id = store._id ? String(store._id) : slugify(city || store.name);
  const lines = [
    `Store: ${store.name}`,
    city ? `City: ${city}` : '',
    store.address ? `Address: ${store.address}` : '',
    store.phone ? `Phone: ${store.phone}` : '',
    store.hours ? `Hours: ${store.hours}` : '',
    'This is a public Auto Stitch store location. See /stores for the map.',
  ].filter(Boolean);

  return {
    key: `store:${id}`,
    source: 'store',
    title: city ? `${store.name}, ${city}` : store.name,
    text: lines.join('\n'),
    url: '/stores',
  };
}

function defaultStoreChunks() {
  return DEFAULT_STORES.map((store) => buildStoreChunk(store)).filter(Boolean);
}

module.exports = {
  formatPkr,
  redactSensitive,
  buildProductChunk,
  buildBoutiqueChunk,
  buildStoreChunk,
  defaultStoreChunks,
};
