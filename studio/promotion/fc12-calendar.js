// FC-12 only. Editorial directions follow the workspace language; customer copy stays in US English.
(() => {
  'use strict';

  // Each pair is [Chinese, English] for seller fields or [TikTok Shop, Amazon] for channel copy.
  const schedule = [
    {
      day: 1,
      topic: ['早上先拿到牙膏', 'Toothpaste before unpacking'],
      format: ['一镜到底', 'One continuous take'],
      hook: ['Could you grab your toothpaste without opening the top?', 'The first thing to pack in the front pocket of a Dopp kit'],
      shot: [
        '侧拍关好的包，先给顶部拉链特写。保持机位，单手从前袋取出旅行装牙膏，再拉远展示主仓仍然合着。保留取物原声。',
        'Start tight on the closed top zipper. In one take, pull a travel tube of toothpaste from the front, then widen to show the top still closed. Keep the zipper sound.'
      ],
      body: 'Put the toothpaste in last, right up front. When you get to the hotel, unzip just that pocket. The bottles and shaver can stay packed until morning.',
      caption: 'Late check-in? Pack the one thing you need tonight in the front zip pocket of the Vorspack toiletry bag. Leave the rest packed until morning.',
      tags: '#Vorspack #TravelToiletryBag #PackingTips #WeekendTrip',
      end: ['Tap the product link for a closer look at the front pocket.', 'See the front pocket in the linked Amazon listing.'],
      kpi: [
        ['记录取物动作结束前的留存和商品点击率。', 'Check retention through the reveal and the product click rate.'],
        ['记录前袋特写带来的链接点击和详情页浏览。', 'Track link clicks and detail page views from the pocket demo.']
      ]
    },
    {
      day: 3,
      topic: ['小瓶放进三个网袋', 'A spot for each travel bottle'],
      format: ['俯拍整理', 'Overhead tutorial'],
      hook: ['Which one’s the face wash?', 'How to keep three travel bottles easy to spot'],
      shot: [
        '俯拍三只高度接近的旅行瓶，分别贴上 shampoo、body wash、face wash。先拍散放，再逐个放入三个小网袋，标签朝向镜头。最后直接取出洗面奶。留存无字幕原片供月底复拍。',
        'Label three similar travel bottles shampoo, body wash and face wash. Film them loose, then place one in each open mesh pocket with labels facing the camera. Pull out the face wash. Save the clean footage for the end of the month.'
      ],
      body: 'Give shampoo, body wash and face wash a pocket each. Turn the labels toward the middle, then reach straight for the face wash. There’s still space in the center for the rest of your routine.',
      caption: 'Three travel bottles, three open mesh pockets. Face the labels in so you can tell what’s what when you look into the bag.',
      tags: '#DoppKit #TravelBottles #PackWithMe #TravelOrganization',
      end: ['Open the product card to see the inside of the bag.', 'Use the Amazon link to check the interior photos.'],
      kpi: [
        ['观察三个网袋全部露出时的留存，记录每千次播放的商品点击。', 'Check retention when all three pockets appear and product clicks per 1,000 views.'],
        ['记录每千次播放的外链点击，保留数据供月底对照。', 'Save outbound clicks per 1,000 views for the month-end comparison.']
      ]
    },
    {
      day: 6,
      topic: ['酒店小台面，打开后还剩多少空间', 'What fits beside a hotel sink?'],
      format: ['实景对照', 'Real-space comparison'],
      hook: ['This is all the counter space I get.', 'How much counter space does an open toiletry bag take?'],
      shot: [
        '固定俯拍洗手池一侧。先拍闭合状态，再完全打开，摆入一只漱口杯作参照。保留台面边缘和水龙头，不用广角夸大空间。',
        'Lock the overhead shot on one side of a sink. Show the bag closed, then open, and place a cup beside it for scale. Keep the counter edges and faucet visible. Avoid a wide-angle lens.'
      ],
      body: 'Here’s the medium bag next to a regular bathroom cup. Open the top, take out the one bottle you need and leave the others in their pockets. That’s the setup on this sink.',
      caption: 'A small hotel sink, shown from above. See how the medium bag opens next to a cup. How much room do you usually get on a hotel counter?',
      tags: '#HotelRoom #SmallSpaceSolutions #WeekendPacking',
      end: ['Tap through for the bag measurements.', 'Compare your counter with the dimensions on Amazon.'],
      kpi: [
        ['按尺寸、能否站立、取物方式归类提问，统计收藏和商品点击。', 'Group questions by size, stability and access. Record saves and product clicks.'],
        ['统计尺寸相关提问和详情页浏览，决定是否提前发布尺量内容。', 'Use size questions and detail page views to decide whether to bring the measuring post forward.']
      ]
    },
    {
      day: 8,
      topic: ['两晚出差的装包清单', 'Two-night business trip packing list'],
      format: ['清单跟拍', 'Packing checklist'],
      hook: ['Two nights away. What actually goes in the bag?', 'A two-night packing list for your toiletry bag'],
      shot: [
        '台面排开旅行装洗护、剃须刀、小梳子和牙膏。每放入一类就勾选屏幕清单。最后正常合上拉链，镜头内注明洗漱用品自备。',
        'Lay out travel toiletries, an electric shaver, a small comb and toothpaste. Check off each group as it goes in. Close the zipper without forcing it. Add a visible “Toiletries not included” label.'
      ],
      body: 'For two nights, start with the travel bottles along the side. The electric shaver goes in the center. Slide a small comb and toothpaste up front, then zip it up and check the list one last time.',
      caption: 'Save this packing list for a short work trip. Travel bottles, shaver, comb, toothpaste. This is the medium black Vorspack bag. Toiletries and accessories are shown for scale and are not included.',
      tags: '#BusinessTravel #PackingList #TravelEssentials #Vorspack',
      end: ['Tap the linked bag to check the size before packing.', 'Find the medium black bag through the Amazon link.'],
      kpi: [
        ['清单收藏率与第 6 天比较，同时看商品点击有没有增加。', 'Compare the save rate with day 6 and check whether product clicks rose too.'],
        ['记录清单收藏率和外链点击率，按相同发布时长比较。', 'Compare saves and outbound click rates over equal time windows.']
      ]
    },
    {
      day: 10,
      topic: ['剃须刀和小配件分开放', 'Keep the shaver and small tools separate'],
      format: ['局部特写', 'Detail close-up'],
      hook: ['Where do the little grooming tools go?', 'A closer look at the long zippered mesh pocket'],
      shot: [
        '先将剃须刀放在主仓中央，再从另一侧拍指甲钳和镊子放入长网袋，跟着拉链移动。合包后重新打开，依次取出两类物品。',
        'Set the shaver in the center. From the other side, show clippers and tweezers going into the long mesh pocket. Follow the zipper, close the bag and open it again to retrieve both groups.'
      ],
      body: 'The shaver is easy to find. It’s the nail clippers that tend to disappear. Slip them into the long mesh pocket with your tweezers and zip it shut. Now both are in one place.',
      caption: 'A simple grooming setup for a weekend trip. Keep the shaver in the main compartment and smaller tools together behind the interior zipper.',
      tags: '#GroomingEssentials #ShavingKit #DoppKit',
      end: ['Tap to see the zippered pocket up close.', 'See the interior pocket layout in the Amazon photos.'],
      kpi: [
        ['比较剃须场景和小瓶场景的商品点击率，再看点击后的下单表现。', 'Compare product click rates for grooming and travel bottles, then check orders per click.'],
        ['比较剃须和小瓶主题的详情页访问及加购表现。', 'Compare detail page visits and adds to cart for the grooming and bottle posts.']
      ]
    },
    {
      day: 13,
      topic: ['下班后带去健身房', 'From the office to the gym'],
      format: ['场景切换', 'Routine transition'],
      hook: ['What stays packed for an after-work gym session?', 'A compact grooming routine for your gym bag'],
      shot: [
        '在长凳上从运动包取出洗漱包，按洗护顺序摆出小瓶和梳子。切到台面用完后逐个收回，再提侧环放回运动包。机位避开其他人。',
        'Film the kit coming out of a gym bag on a bench. Line up small bottles and a comb in order of use. Cut to the counter, repack and lift by the side loop. Keep other people out of frame.'
      ],
      body: 'A quick gym reset starts with one small kit. Take it out by the side handle, pull the comb from the front and open the top for your shower bottles. Repack it before you head home.',
      caption: 'For the days you go straight from your desk to the gym. One grab by the side handle gets your toiletries from the locker to the sink.',
      tags: '#GymBagEssentials #AfterWorkWorkout #GymRoutine',
      end: ['Check the linked kit against your gym bag essentials.', 'Check the measurements for your gym bag on Amazon.'],
      kpi: [
        ['比较健身与出差两类内容每千次播放的商品点击和订单。', 'Compare product clicks and orders per 1,000 views for gym and work travel posts.'],
        ['对照健身与出差两条内容的外链点击和可归因订单。', 'Compare outbound clicks and attributed orders for gym and business travel.']
      ]
    },
    {
      day: 15,
      topic: ['中号包有多大', 'Measure the medium bag'],
      format: ['实物尺量', 'Tape-measure demo'],
      hook: ['Will the medium size fit in that gap in your suitcase?', 'Vorspack medium toiletry bag dimensions in inches'],
      shot: [
        '软尺零刻度对齐包体边缘，依次拍长、宽、高，屏幕列出标称外尺寸 10 × 5 × 5.5 英寸。再放到箱内作比例参考。若实物与标称不符，先核对款式和尺码。',
        'Align the tape at zero and film all three sides. Show the listed outside dimensions of 10 × 5 × 5.5 inches, then place the bag in a suitcase. Check the variant before posting if the measurements differ.'
      ],
      body: 'The medium Vorspack bag measures about ten by five by five and a half inches on the outside. Measure the space next to your packing cubes and leave a little room for the zipper.',
      caption: 'Shopping for a medium travel toiletry bag? The listed outside dimensions are 10 × 5 × 5.5 inches. Compare those with the space in your own suitcase.',
      tags: '#PackingCubes #TravelGear #BagSize #Vorspack',
      end: ['Tap the product link and select medium in black.', 'Open the Amazon listing to confirm the medium black size.'],
      kpi: [
        ['记录商品点击到下单的转化率和仍未被解答的尺寸问题。', 'Track product click-to-order conversion and any remaining questions about size.'],
        ['对照尺量内容和台面内容的详情页浏览与购买量，注明各自流量。', 'Compare detail page views and purchases for the measurement and sink posts, noting each traffic volume.']
      ]
    },
    {
      day: 17,
      topic: ['三个还是四个网袋', 'Three mesh pockets or four?'],
      format: ['结构答疑', 'Pocket count Q&A'],
      hook: ['Count the mesh pockets with me. The fourth one has a zipper.', 'Inside the Vorspack Dopp kit, pocket by pocket'],
      shot: [
        '从袋口俯拍，用 1、2、3 标出三个独立小网袋。转到另一侧拉开长网袋，标出 4。最后单拍包外前拉链袋，注明它单独计算。',
        'Look down into the bag and label the three open mesh pockets 1, 2 and 3. Turn to the long zippered mesh pocket and label it 4. Show the exterior front pocket separately.'
      ],
      body: 'Three open mesh pockets line one side. Across from them is a longer mesh pocket with its own zipper. That makes four inside. The front zip pocket is on the outside.',
      caption: 'A quick map of the Vorspack toiletry bag. Three open mesh pockets and one long zippered mesh pocket inside, plus a separate zip pocket up front.',
      tags: '#PocketTour #ToiletryOrganizer #TravelTips',
      end: ['Open the product card for the full pocket layout.', 'Follow the Amazon link for a closer look inside.'],
      kpi: [
        ['检查第四个网袋揭示前后的留存变化，记录买家是否仍在问分区数量。', 'Check retention around the fourth-pocket reveal and note repeat questions about the layout.'],
        ['记录图片浏览带来的商品页访问，以及分区问题的变化。', 'Record product page visits from the tour and changes in the questions shoppers ask.']
      ]
    },
    {
      day: 20,
      topic: ['从行李箱到洗手台', 'From suitcase to sink'],
      format: ['连续动作', 'Follow-the-bag shot'],
      hook: ['First thing out of the suitcase? Follow the brown loop.', 'A suitcase-to-sink walkthrough with the medium black kit'],
      shot: [
        '从打开的行李箱开始，手抓棕色侧提环提起包，转场落在洗手台。保持提环在同一画面位置，最后拍单手取梳子。避免把提环拍成独立挂钩。',
        'Start inside an open suitcase. Lift the bag by the brown side loop and match the movement as you set it by the sink. Finish by taking out a comb. Show the loop exactly as supplied.'
      ],
      body: 'Pack the kit with the brown loop facing up. At check-in, grab the loop, carry the bag over to the sink and pull your comb from the front pocket. The clothes can stay put.',
      caption: 'One detail to try on your next trip. Leave the side handle facing up when you pack, so the bag is easy to lift out after check-in.',
      tags: '#HotelCheckIn #TravelHack #DoppKit',
      end: ['See the side handle on the linked black bag.', 'Use the Amazon link to see the black bag with brown trim.'],
      kpi: [
        ['比较提环转场和第 15 天尺量开头的前两秒留存及商品点击率。', 'Compare two-second retention and product click rates with the measuring tape opening from day 15.'],
        ['比较提环转场和第 15 天尺量开头的外链点击率，标注流量来源。', 'Compare outbound click rates for the side-loop and day 15 tape-measure openings by traffic source.']
      ]
    },
    {
      day: 22,
      topic: ['牙膏先取，剃须刀留到明早', 'Tonight’s essentials and tomorrow’s shave'],
      format: ['早晚分区', 'Evening and morning routine'],
      hook: ['Pack tonight on the outside and tomorrow on the inside.', 'How to pack a toiletry bag by time of day'],
      shot: [
        '左右分屏，左侧夜间开前袋拿牙膏，右侧清晨开主仓拿剃须刀。用相同包和台面，以不同灯光区分时段。结尾切回两类物品的收纳位置。',
        'Use a split screen. On the left, take toothpaste from the front pocket at night. On the right, take the shaver from the main compartment in the morning. Keep the bag and counter the same, changing only the lighting.'
      ],
      body: 'For a late arrival, group things by when you’ll need them. Toothpaste goes in the front pocket for tonight. The electric shaver and face wash stay inside for the morning.',
      caption: 'Pack in the order you’ll unpack. Keep the first stop in the front pocket and the morning routine inside.',
      tags: '#OvernightTrip #PackingRoutine #TravelOrganization',
      end: ['Tap to check both compartments on the linked bag.', 'See both compartments on the Amazon product page.'],
      kpi: [
        ['和第 1 天的前袋演示比较收藏率及商品点击率，记录场景差异。', 'Compare saves and product click rates with the front-pocket demo on day 1. Note the different setting.'],
        ['对照第 1 天的外链点击率，观察按时段讲解是否带来更多商品页访问。', 'Compare outbound click rates with day 1 and check detail page traffic for this routine.']
      ]
    },
    {
      day: 24,
      topic: ['只装一晚需要的东西', 'Pack for one night'],
      format: ['极简清单', 'Minimal packing list'],
      hook: ['One night away. What would you leave at home?', 'A pared-down overnight toiletry kit'],
      shot: [
        '摊开两晚的清单，将这次用不到的用品移出画面。留下洗面奶、牙膏、小梳子和旅行瓶。用俯拍展示少装时的包内空间，正常拉上拉链。',
        'Lay out the two-night checklist and move unneeded items aside. Keep face wash, toothpaste, a small comb and a travel bottle. Show the space left inside from above and close the zipper normally.'
      ],
      body: 'Start with the evening and morning routines you’ll actually use. Pack a travel bottle and face wash along the side, then slide toothpaste and a comb into the front pocket. Leave the middle open.',
      caption: 'Overnight packing for a light routine. A few small essentials in the pockets, with space left in the center. What makes your one-night list?',
      tags: '#MinimalPacking #OvernightBag #TravelLight',
      end: ['Tap to compare the medium size with your packing list.', 'Check the linked Amazon size details against your overnight list.'],
      kpi: [
        ['和第 8 天两晚清单对照，分别记录收藏和每千次播放的商品点击。', 'Compare saves and product clicks per 1,000 views with the two-night checklist on day 8.'],
        ['对照第 8 天的收藏和有效外链点击，比较一晚与两晚需求。', 'Compare saves and valid outbound clicks with the two-night list on day 8.']
      ]
    },
    {
      day: 27,
      topic: ['退房前最后一次检查', 'The checkout sweep'],
      format: ['离店打包', 'Checkout routine'],
      hook: ['Before you turn in the room key, check the sink.', 'A bathroom checklist for hotel checkout'],
      shot: [
        '用空包开始，在置物架、台面和洗手池边各留一件用品。逐一收回瓶子、剃须刀、梳子，给空台面停留一秒，最后提包入箱。注意镜面隐私。',
        'Start with an empty bag. Frame the shelf, counter and sink edge. Pack the bottles, shaver and comb in sequence, hold on the clear counter for a second, then carry the bag to the suitcase. Check reflections for privacy.'
      ],
      body: 'Look along the shelf for travel bottles, check by the outlet for your shaver and pick up the comb beside the sink. One last look across the counter, then the whole kit goes back in the suitcase.',
      caption: 'Save this for checkout day. Shelf, outlet, sink. Three places to check before the bathroom kit goes back in your luggage.',
      tags: '#HotelCheckout #TravelChecklist #PackWithMe',
      end: ['Tap to see the travel bag used in this routine.', 'Find the bag from this checkout routine on Amazon.'],
      kpi: [
        ['观察清单的收藏和分享，再查看每千次播放的商品点击，区分实用价值与购买意向。', 'Check saves and shares alongside product clicks per 1,000 views to separate usefulness from shopping interest.'],
        ['对比分享量和外链点击量，判断清单是否引导买家查看商品。', 'Compare shares with outbound clicks to see whether the checklist led shoppers to the product.']
      ]
    },
    {
      day: 29,
      topic: ['重拍开场，先展示网袋里的小瓶', 'Retest the bottle reveal'],
      format: ['开场复测', 'Opening retest'],
      hook: ['Face wash, right here.', 'Three bottles in three mesh pockets'],
      shot: [
        '沿用第 3 天原片，仅换前两秒。第一帧直接从网袋抽出洗面奶，后续顺序、口播、字幕和商品保持一致。沿用原发布时段，记录两个版本各自的链接。',
        'Use the day 3 footage. Replace only the opening two seconds with the face wash coming out of its pocket. Keep the rest of the edit, voiceover, text and product the same. Match the posting time and log each link separately.'
      ],
      repeatDay: 3,
      kpi: [
        ['与第 3 天对齐发布后 48 小时的播放量、前两秒留存和每千次播放的商品点击。', 'Compare views, two-second retention and product clicks per 1,000 views with day 3 at the same 48-hour mark.'],
        ['分别跟踪两版，比较发布后 48 小时每千次播放的外链点击，稍后再核对订单。', 'Track each edit separately. Compare outbound clicks per 1,000 views at 48 hours and revisit orders later.']
      ]
    },
    {
      day: 30,
      topic: ['购买前先看尺寸、分区和取物', 'Size, pockets and quick access in one tour'],
      format: ['选购指南', 'Buyer’s guide'],
      hook: ['Three things to check before you pack a new toiletry bag.', 'Is the medium Vorspack bag a fit for your routine?'],
      shot: [
        '用第 15 天的尺量镜头开场，接第 17 天的内部分区，最后用第 1 天取牙膏的连续动作收尾。字幕逐项对应实拍。如有真实高频问题，可用其原意改写开场。',
        'Open with the measurement from day 15, cut to the pockets from day 17 and close with the toothpaste shot from day 1. Match labels to the footage. If a real question keeps coming up, paraphrase it in the opening.'
      ],
      body: 'The medium black bag is about ten inches long. Inside, three open mesh pockets hold your travel bottles and the longer pocket zips closed. Keep toothpaste up front so you can reach it with the top closed.',
      caption: 'The medium Vorspack toiletry bag in one quick tour. Check the size, look inside and see how the front pocket opens. One bag included. Toiletries are shown for scale.',
      tags: '#Vorspack #TravelToiletryBag #PackingGuide',
      end: ['Tap the product link to check the full measurements and color.', 'Follow the Amazon link for the full measurements and a closer look at the black finish.'],
      kpi: [
        ['观察商品点击和点击后下单，次月在相同时长下与三条原片比较。', 'Review product clicks and orders per click next month against all three originals at matching ages.'],
        ['记录外链点击与可归因购买，次月复核后决定是否作为常驻选购内容。', 'Revisit outbound clicks and attributed purchases next month before featuring this as a permanent guide.']
      ]
    }
  ];

  function entries(tt, en) {
    const language = en ? 1 : 0;
    const channel = tt ? 0 : 1;
    return schedule.map(item => {
      // The day 29 opening is measured against the same script and caption as day 3.
      const script = item.repeatDay ? schedule.find(ref => ref.day === item.repeatDay) : item;
      return {
        day: item.day,
        topic: item.topic[language],
        format: item.format[language],
        hook: item.hook[channel],
        shot: item.shot[language],
        body: script.body,
        caption: script.caption,
        tags: script.tags,
        end: script.end[channel],
        kpi: item.kpi[channel][language]
      };
    });
  }

  function plan(context) {
    const c = context || {};
    const t = typeof c.t === 'function' ? c.t : (zh, en) => c.en ? en : zh;
    const rows = Array.isArray(c.entries) ? c.entries.filter(Boolean) : [];
    const published = rows.filter(r => r.published);
    const missing = published.filter(r => !String(r.link || '').trim()).length;
    const traffic = c.tt ? t('商品点击', 'product clicks') : t('外链点击', 'outbound clicks');
    const stage = (days, zh, en, zhSteps, enSteps) => [
      t('第 ' + days + ' 天', 'Days ' + days), t(zh, en), t(zhSteps, enSteps)
    ];
    const progress = rows.length
      ? t('本期共 ' + rows.length + ' 条，已发布 ' + published.length + ' 条。', published.length + ' of ' + rows.length + ' posts published.')
      : t('先确定首个发布日期，并给每条内容分配拍摄与发布负责人。', 'Choose a start date and assign an owner for filming and publishing each post.');
    const followUp = missing
      ? t('其中 ' + missing + ' 条缺少链接，复盘前补录并核对落地页。', 'Check the ' + missing + ' missing ' + (missing === 1 ? 'link' : 'links') + ' and verify the landing pages before reviewing results.')
      : '';

    return [
      {
        title: t('30 天运营目标与账号定位', '30-day audience and editorial goal'),
        paragraphs: [
          [progress, followUp].filter(Boolean).join(' '),
          t('把账号做成一份可以照着收拾的旅行清单。优先服务经常短途出差、周末出行或下班后去健身房的人。每条只解决一个问题，前两秒看见动作，接着演示收纳位置，结尾指向同一款中号黑色洗漱包。',
            'Build a practical packing guide for business travelers, weekenders and people who head to the gym after work. Show an action in the first two seconds, solve one packing problem and lead viewers to the same medium black bag.'),
          c.tt
            ? t('用竖屏近景拍拉链、放瓶和提包动作。每条发布前核对商品卡、规格与可售状态，发布后从前台打开原帖验证商品入口，记录原帖链接。自然内容和付费放量分开记录。',
              'Film vertical close-ups of the zipper, bottles and handle. Check the product card, variant and availability before posting. Open the published post, verify the shopping link and save the post URL. Track organic and paid traffic separately.')
            : t('在品牌站外账号发布。每条内容使用独立的商品跟踪链接。符合条件时按渠道和内容建立 Amazon Attribution 链接，跳转后核对美国站商品及规格。无法追踪购买时只报告可验证的点击。',
              'Publish on the brand’s own social channels. Use a distinct product link for each post. Where eligible, create Amazon Attribution links by channel and post. Verify the US product and variant. If purchase tracking is unavailable, report only verified clicks.')
        ],
        copies: [{
          label: t('英文账号简介', 'Profile bio'),
          text: 'Vorspack | Travel packing tips for weekend trips, workdays and the gym.'
        }]
      },
      {
        title: t('四周排期与非发布日任务', 'Four-week plan and work between posts'),
        paragraphs: [t('前四周每周发布三条，最后两天复测开场并整理选购指南。以实际排期为准，改期时同步调整拍摄和复盘日期。',
          'Publish three posts per week for four weeks, then retest one opening and release a buyer’s guide. Move filming and review dates with any schedule changes.')],
        headers: [t('阶段', 'Period'), t('内容任务', 'Editorial focus'), t('跟进动作', 'Follow-up work')],
        rows: [
          stage('1–7', '先观察前袋、网袋和小台面哪种需求更强。', 'Compare access, pockets and limited counter space.',
            '第 2 天检查购买入口。第 4 天归类小瓶和尺寸提问。第 5 天拍台面对照。第 7 天登记首批数据，把未满 48 小时的内容留待补看。',
            'Day 2, test the shopping link. Day 4, sort bottle and size questions. Day 5, film the sink. Day 7, record initial results and flag posts under 48 hours old.'),
          stage('8–14', '用出差、剃须、健身三个场景识别购买人群。', 'Explore work trips, grooming and gym routines.',
            '第 9 天把清单整理成置顶评论。第 11 天回答配件是否随附。第 12 天准备健身用品。第 14 天比较场景点击，列出尚未解答的问题。',
            'Day 9, pin the checklist. Day 11, explain what is included. Day 12, prepare the gym kit. Day 14, compare clicks by setting and list unresolved questions.'),
          stage('15–21', '用尺量、网袋计数和连续动作回答选购疑问。', 'Answer buying questions with measurements, a pocket count and a walkthrough.',
            '第 16 天核对商品页尺寸。第 18 天整理网袋计数反馈。第 19 天拍从箱子到台面的转场。第 21 天挑选带来有效点击的场景。',
            'Day 16, check listing dimensions. Day 18, review pocket questions. Day 19, film the suitcase transition. Day 21, shortlist scenes that led to product visits.'),
          stage('22–28', '测试早晚分区、一晚清单与退房检查。', 'Try time-of-day packing, an overnight list and a checkout sweep.',
            '第 23 天复核前袋两种讲法。第 25 天比较一晚与两晚清单。第 26 天补拍退房镜头。第 28 天锁定第 3 天原片、原文案和基准数据。',
            'Day 23, compare the two front-pocket stories. Day 25, review both packing lists. Day 26, film checkout. Day 28, retrieve the day 3 footage, copy and baseline.'),
          stage('29–30', '换开场复测，再发布选购指南。', 'Retest the opening and publish the buyer’s guide.',
            '保留原片，分别登记新旧版本。满 48 小时后补录点击，满 7 天再看订单，安排至下个周期。',
            'Keep both versions and log them separately. Schedule a 48-hour click check and a seven-day order review in the next cycle.')
        ]
      },
      {
        title: t('复盘与下月选题', 'Review and next month’s topics'),
        paragraphs: [
          t('每条在发布后 48 小时记录播放量、' + traffic + '和当时的价格、库存及促销。每千次播放点击数等于点击量除以播放量再乘 1,000。缺少播放或归因数据时留空。第 7 天回看订单，平台仍在回传时再补录。',
            'At 48 hours, log views, ' + traffic + ', price, stock and promotions. Divide clicks by views and multiply by 1,000. Leave unavailable metrics blank. Revisit orders after seven days and refresh if attribution is still settling.'),
          t('比较同渠道、同观察时长的数据。第 29 天只换开头，对照第 3 天。若前期脚本已修改，复测时沿用实际发布版本的后半段和配文。流量太少或遇到活动换价时先不下结论，下一轮再测。',
            'Compare posts of the same age on the same channel. For the day 29 retest, carry over the actual day 3 caption and footage after the opening. If traffic is thin or the offer changed, repeat the test before drawing conclusions.')
        ],
        headers: [t('观察到的情况', 'Signal'), t('下一步', 'Next action')],
        rows: [
          [t('观众在动作出现前离开', 'Viewers leave before the demo'),
            t('剪掉开箱铺垫，第一帧直接打开前袋或取出小瓶，主体与结尾保持一致。', 'Start with the front zipper or the bottle reveal. Keep the rest of the video and the closing line unchanged.')],
          [t('收藏多，商品访问少', 'Saves outpace product visits'),
            t('保留实用清单，补拍包内全景和尺寸，让买家知道画面里是哪一款。', 'Keep the checklist. Add a full interior view and dimensions so shoppers can identify the exact bag.')],
          [t('点击多，下单少', 'Clicks rise but orders lag'),
            c.tt
              ? t('先检查商品卡规格、库存、价格和运费，核对画面与详情页卖点。补齐缺失信息后再判断是否增加投放。', 'Verify the product card, variant, availability, price, shipping and listing claims before considering more ad spend.')
              : t('逐条验证外链和商品变体，确认归因数据完整，再检查到手价、配送和详情页。', 'Test the tracking links and product variants. Check attribution coverage, delivered price, delivery dates and listing details.')],
          [t('点击和有效订单都稳定', 'Clicks and confirmed orders hold up'),
            t('把该场景列为下月系列，保留原帖作对照。优先复拍两个不同开头，再用一条买家问答验证新需求。', 'Build a series around the scene. Keep the original as a benchmark, try two new openings and test one new buying question.')]
        ]
      }
    ];
  }

  window.FC12PromotionCalendar = Object.freeze({entries, plan});
})();
