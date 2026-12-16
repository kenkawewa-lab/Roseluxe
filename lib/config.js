// Store-wide settings. Change these to match your shop.
module.exports = {
  storeName: 'Roseluxe Collection',
  currency: process.env.CURRENCY || 'USD',
  locale: process.env.LOCALE || 'en-US',
  // Flat shipping fee, and the order total above which shipping is free.
  shippingFee: Number(process.env.SHIPPING_FEE ?? 8),
  freeShippingOver: Number(process.env.FREE_SHIPPING_OVER ?? 150),
  categories: { clothes: 'Clothes', shoes: 'Shoes' },
};
