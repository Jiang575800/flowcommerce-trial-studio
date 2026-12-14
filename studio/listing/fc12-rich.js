// FC-12 US rich content. Photo keys reuse the intake album. Numeric selections
// belong to the existing art picker and remain compatible with saved drafts.
(() => {
  'use strict';
  const handle = ['old12_g4',[3,14.4,44.8,32.4],1];
  window.FCListingRich.register('B08NC27SNG', {
    revision: 1,
    detailNames: {2:['主仓俯视图','Main compartment from above'],3:['拉链特写','Zipper close-up'],4:['棕色提手特写','Side handle close-up'],5:['行李箱场景','Inside a suitcase']},
    photoNames: {
      'FC-12-O01':'Front view on white', 'FC-12-O02':'At the sink',
      'FC-12-O03':'Packed bag from above', 'FC-12-O04':'Opening the bag',
      'FC-12-O05':'Packing a suitcase', 'FC-12-A01':'Interior mesh pockets',
      'FC-12-A02':'Filled main compartment', 'FC-12-A03':'Open front pocket',
      'FC-12-A04':'Base and side handle'
    },
    amazon: {
      brief: '请按到酒店、摊开用品、拿小件、打包离开这条动线来排。',
      english: 'Show the bag at the sink, how the pockets keep items organized, and how it packs for the next trip.',
      rows: [
        {p:'FC-12-O02', t:'From suitcase to sink',
          b:'Keep your daily essentials together from the moment you pack to the moment you arrive. The wide-opening main compartment gives you easy access to travel bottles, shaving supplies and other toiletries.'},
        {p:'FC-12-A01', t:'Everything in Its Place',
          b:'Three mesh pockets keep travel bottles organized, while a zippered mesh pocket keeps smaller items together.'},
        {p:'FC-12-A03', t:'Quick-Access Front Pocket',
          b:'Keep a comb, toothpaste or other everyday essentials within easy reach without opening the main compartment.'},
        {p:4, t:'Easy to Carry',
          b:'Grab the side handle to carry your toiletry bag from your suitcase to the bathroom.'},
        {p:'FC-12-O05', t:'Ready for Your Next Trip',
          b:'Zip it up and tuck it beside your clothes. The compact shape makes it easy to pack for a weekend getaway or a business trip.'}
      ],
      // Percentages in the source image. Trim the white frame and the yellow
      // caption below the original handle detail, without changing the gallery.
      frames: {
        'FC-12-A01':['FC-12-A01',[0,10.3,100,79.4],1],
        'FC-12-A03':['FC-12-A03',[0,10.3,100,79.4],1],
        4:handle
      },
      bleed:['FC-12-O02','FC-12-O05'],
      darkEnd:true
    },
    tiktok: {
      rows: [
        {p:'FC-12-A02', t:'Pack More, Dig Less',
          b:'Keep travel bottles, shaving essentials and small accessories organized and easy to find.'},
        {p:'FC-12-A03', t:'Grab What You Need',
          b:'The front zip pocket keeps your everyday essentials within reach without unpacking the whole bag.'},
        {p:5, t:'Pack Up and Go',
          b:'Zip it up, grab the side handle and tuck it into your suitcase for the next trip.'}
      ],
      // Give the tall contents room without stretching the square photos.
      frames: {
        'FC-12-A02':['FC-12-A02',[0,6.5,100,87],1],
        'FC-12-A03':['FC-12-A03',[0,12,100,76],1],
        4:handle
      }
    }
  });
})();
