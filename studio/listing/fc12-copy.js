// Keep the archived source text for matching older drafts only. The public
// catalog and Studio identify this listing by its original ASIN.
(() => {
  'use strict';
  const asin = 'B08NC27SNG';
  const item = window.FCsampleData.art.items.find(row => row.asin === asin);
  if (!item) throw new Error('无法匹配洗漱包商品文案。');

  item.copyDefaults = {
    amazon: {
      revision: 1,
      prompt: "突出旅行收纳、分区整理和快速取物。结合旅行装洗护用品、电动剃须刀和牙膏等实际使用场景，介绍内部网袋、独立前袋和侧提手的便利性。语言自然、简洁，符合美国消费者的阅读习惯。",
      promptEnglish: "Focus on packing for travel, organizing toiletries and finding things quickly. Use travel-size toiletries, an electric shaver and toothpaste to show how the interior mesh pockets, separate front pocket and side handle help. Keep the wording natural and concise for US shoppers.",
      copy: {
        title: "Vorspack Travel Toiletry Bag with 4 Mesh Pockets, Medium, Black",
        highlight: "Front zip pocket for quick access, roomy main compartment for grooming essentials and a convenient side handle",
        bullets: [
          "Organized Storage for Everyday Essentials\nThree individual mesh pockets keep travel-size shampoo, body wash and facial cleanser neatly separated and easy to find.",
          "Room for Your Grooming Routine\nThe spacious main compartment leaves room for an electric shaver, shaving cream and other personal care essentials alongside your travel bottles.",
          "Quick-Access Front Pocket\nKeep your toothpaste, comb or other frequently used items in the front zippered pocket for easy access without opening the main compartment.",
          "Small Items Stay Together\nA long interior zippered mesh pocket keeps nail clippers, tweezers and smaller grooming accessories separate from larger toiletries.",
          "Compact and Easy to Carry\nMeasuring 10 x 5 x 5.5 inches, this medium toiletry bag fits conveniently in your luggage. The side handle makes it easy to carry or hang by the sink."
        ],
        desc: "Make packing for your next trip a little easier with the Vorspack Travel Toiletry Bag.\n\nKeep your travel bottles neatly organized, your shaving essentials within reach and your smaller accessories securely tucked away. When you arrive at your hotel, simply grab the side handle and take everything you need straight to the bathroom.\n\nThe classic black design with contrasting brown accents works well for business trips, weekend getaways, gym visits and everyday bathroom organization.\n\nIncludes one medium toiletry bag. Toiletries and accessories are not included.",
        keywords: "dopp kit shaving pouch grooming organizer wash case overnight bathroom accessories mens womens gym suitcase personal care"
      }
    }
  };

  const listing = window.FCproducts?.find(p => p.original === asin);
  const brief = window.FCbrief?.[listing?.id];
  if (brief) {
    for (const [platform, profile] of Object.entries(item.copyDefaults)) {
      brief[platform] = structuredClone(profile.copy);
    }
  }
})();
