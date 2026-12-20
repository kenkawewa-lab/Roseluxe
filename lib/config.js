// Store-wide settings. Change these to match your shop.
module.exports = {
  storeName: 'Roseluxe Collection',
  currency: process.env.CURRENCY || 'KES',
  locale: process.env.LOCALE || 'en-KE',
  // Delivery options and prices are in data/shipping.json. This one is free in-store pickup.
  pickupId: 'pickup',
  categories: { clothes: 'Clothes', shoes: 'Shoes' },
};
