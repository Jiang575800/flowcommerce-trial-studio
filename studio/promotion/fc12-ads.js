// FC-12 US plans. The caller resolves product identity and supplies the current
// campaign snapshot. Suggested targets and edits never mutate the seller's draft.
(() => {
  'use strict';

  const positive = n => Number.isFinite(n) && n > 0;
  const percent = n => Number(n.toFixed(2)) + '%';
  const centsDown = n => Math.floor(n * 100 + 1e-8) / 100;
  const count = n => Number.isSafeInteger(n) && n >= 0 ? n : 0;

  // Each phase consumes part of one observation window. Do not allocate the
  // entire daily budget separately to every keyword, video or channel.
  function schedule(c, phases) {
    const { t, days, daily, money } = c;
    const valid = Number.isInteger(days) && days >= 1 && days <= 365;
    const rows = [];
    let first = 1;
    if (valid) {
      for (const [until, action] of phases) {
        const last = Math.min(until, days);
        const label = first === last
          ? t(`第 ${first} 天`, `Day ${first}`)
          : t(`第 ${first}–${last} 天`, `Days ${first}–${last}`);
        rows.push([label, positive(daily) ? money(daily * (last - first + 1)) : '—', action]);
        if (last === days) break;
        first = last + 1;
      }
    }
    return {
      title:t('预算安排与检查日程', 'Spending plan and checkpoints'),
      paragraphs:[
        valid && positive(daily)
          ? t('各阶段共用同一笔预算。阶段金额按日预算乘天数计算，复盘以实际消耗为准。提前结束就按当日数据结算，延长观察期前重新确认总额。',
              'All phases share one budget. Planned spend equals days times daily budget. Reconcile actual costs if you stop early and review total spend before extending the test.')
          : t('先确定日预算和观察天数，再安排分阶段支出。', 'Set a daily budget and an observation window before allocating spend.')
      ],
      ...(rows.length ? {headers:[t('观察期', 'Period'), t('计划金额', 'Planned spend'), t('检查与操作', 'Action')], rows} : {})
    };
  }

  // The quoted bid is a sensitivity assumption. Observed CPC can differ.
  function bidReview(c) {
    const {t, money, available, acos, cpc, cvr, bid} = c;
    const title = t('每单广告费与竞价空间', 'Cost per order and bid limits');
    if (!positive(available)) {
      return {title, paragraphs:[Number.isFinite(available)
        ? t('扣除成本、预留利润和平均佣金后，每单已没有可用广告费。先核对折扣后售价、履约成本和目标利润，再决定是否投放。',
            'Unit costs, planned profit and expected commission leave no room for ads. Check the discounted price, fulfillment cost and profit goal before committing spend.')
        : t('先确认实际售价、每单成本、预留利润和计佣条件。补齐后再评估可承受的获客成本。', 'Confirm price, unit costs, profit goal and commission terms to calculate an affordable acquisition cost.')]};
    }
    const paragraphs = [
      t(`每单广告费控制在 ${money(available)} 以内${positive(acos) ? '，对应目标 ACoS 上限约 ' + percent(acos) : ''}。这个上限已预留目标利润。优惠、退货或履约成本变动后，用实际结算金额重算。`,
        `Keep ad cost per order within ${money(available)}${positive(acos) ? ' for a target ACoS ceiling of about ' + percent(acos) : ''}. This preserves the planned profit per unit. Recalculate from settlement data after changes in discounts, returns or fulfillment costs.`)
    ];
    if (!positive(cvr) || cvr > 100 || !positive(bid)) {
      paragraphs.push(t('补齐起始竞价与预估点击转化率后，再检查转化波动对订单成本的影响。', 'Enter a starting bid and click conversion estimate to test how conversion changes affect order costs.'));
      return {title, paragraphs};
    }
    const max = Number.isFinite(cpc) ? cpc : centsDown(available * cvr / 100);
    const recommendation = bid > max
      ? t('起始竞价超过测算值。先下调基础竞价，并检查广告位加价，控制单次点击成本。', 'The bid exceeds the estimate. Reduce the base bid and check placement adjustments before launch.')
      : t('起始竞价在测算范围内。先保持出价，查看不同搜索词的实际点击成本。', 'The bid is within the estimate. Hold it steady and inspect the actual CPC of each query.');
    paragraphs.push(t(`按 ${percent(cvr)} 的点击转化率，每次点击最多可承担 ${money(max)}。`,
      `At ${percent(cvr)} conversion, the affordable CPC is ${money(max)}. `) + recommendation);
    paragraphs.push(t(`下表假设实际平均 CPC 等于起始竞价 ${money(bid)}。每单广告费取平均 CPC 除以转化率。归因期结束后，改用各词实付 CPC 和实际转化率计算。`,
      `The comparison assumes average CPC equals the opening bid of ${money(bid)}. Divide CPC by conversion rate for cost per order. Once attribution settles, use each query’s actual CPC and order count.`));
    const minimum = bid / available * 100;
    paragraphs.push(minimum <= 100
      ? t(`在这个点击成本下，需约 ${percent(minimum)} 的点击转化率才能保留目标利润。若某个词的实际转化持续偏低，按该词的转化率重新计算可承受 CPC，避免用全店平均值抬高出价。`,
          `This click cost requires roughly ${percent(minimum)} conversion to preserve planned profit. Recalculate the CPC limit for persistently weaker queries using their own conversion rates. A storewide average can overstate what you can afford.`)
      : t('若按此点击成本成交，即使每次点击都有一笔单件订单也会超支。先下调出价或改善单件利润。',
          'At that CPC even one single-unit order per click would exceed the allowance. Reduce bids or improve unit margins first.'));
    const rates = [cvr - 3, cvr, cvr + 3].filter(rate => rate > 0 && rate <= 100);
    return {
      title, paragraphs,
      headers:[t('点击转化率', 'Conversion'), t('每单广告费', 'Cost / order'), t('与目标比较', 'Against goal')],
      rows:rates.map(rate => {
        const cost = Math.round(bid * 10000 / rate + 1e-8) / 100;
        const delta = Math.round((cost - available) * 100) / 100;
        return [percent(rate), money(cost), delta === 0 ? t('持平', 'On target') : delta > 0
          ? t('超出 ', 'Over by ') + money(delta) : t('余量 ', 'Room left ') + money(-delta)];
      })
    };
  }

  function amazon(c) {
    const {t} = c;
    const targets = [...new Set((c.targets || []).map(id => id.trim().toUpperCase())
      .filter(id => /^[A-Z0-9]{10}$/.test(id) && id !== c.productId?.trim().toUpperCase()))];
    const modes = {
      auto:t('当前选择自动定向。先分别观察紧密匹配、宽泛匹配、同类商品和关联商品。记录钱花在哪一组，再看具体查询或商品页，防止总平均值掩盖浪费。',
        'Automatic targeting is selected. Compare close match, loose match, substitutes and complements separately. Trace spend to individual queries and detail pages before relying on the campaign average.'),
      product:targets.length
        ? t(`当前选择商品定向。先审核 ${targets.length} 个候选 ASIN 的款型与到手价，去掉父体、失效变体及本店商品，保留可以正面比较的单件中号包。`,
            `Product targeting is selected. Check the size and delivered price of the ${targets.length} candidate ASINs. Exclude parent listings, inactive variants and your own catalog. Keep comparable single medium bags.`)
        : t('当前选择商品定向。先补入可售的同类子 ASIN，排除本商品和不对应的变体后再开始。', 'Product targeting is selected. Add comparable, purchasable child ASINs and exclude your own item and mismatched variants.'),
      keyword:(c.terms || []).length
        ? t('当前选择手动关键词。将实际投放词分成品类词和功能词，两组使用相同的商品与价格。按搜索词对照每单广告费，判断买家愿意为哪种收纳方式下单。',
            'Manual keyword targeting is selected. Compare category queries with feature queries at the same price for the same listing. Use search-term cost per order to see which storage benefit draws buyers.')
        : t('当前选择手动关键词。先从下方挑选一组最能被商品图证明的词，确认匹配方式后再开始。', 'Manual keywords are selected. Start with one set of terms the product images can substantiate and confirm its match type.')
    };
    const ideas = [
      [t('核心品类', 'Category'), 'travel toiletry bag', t('词组探索，找出买家常加的尺寸和用途限定词。', 'Use phrase match to find size and use modifiers.')],
      [t('剃须用品', 'Grooming'), 'mens dopp kit', t('精准起测，核对剃须刀与旅行瓶同放的画面。', 'Start with exact match. Show the shaver alongside travel bottles.')],
      [t('分装小瓶', 'Small bottles'), 'toiletry bag with mesh pockets', t('精准起测，主看三只独立网袋能否带来成交。', 'Use exact match to assess demand for the three open mesh pockets.')],
      [t('随手取物', 'Quick access'), 'toiletry bag with front zipper pocket', t('精准起测，详情图展示主仓合上后仍能拿到牙膏。', 'Use exact match. Show access to toothpaste with the main zip closed.')],
      [t('短途出差', 'Short trips'), 'weekend travel toiletry bag', t('词组扩展，检查买家偏好单件中号还是整套收纳袋。', 'Use phrase match to check if buyers want a medium bag or a set.')],
      [t('健身洗浴', 'After the gym'), 'gym shower bag for men', t('独立验证场景，检查查询是否实际在找浴篮。', 'Test separately. Watch for searches for a shower caddy.')]
    ];
    const configured = new Set([...(c.terms || []), ...(c.neg || [])].map(x => x.trim().toLowerCase()));
    const candidates = ideas.filter(row => !configured.has(row[1]));
    return [
      {
        title:t('切入点 · 出差打包与分区取物', 'Why a traveler would choose this bag'),
        paragraphs:[
          t('把买家放在出差前一晚。洗面奶和剃须刀能否一起装下？到酒店后能否单独拿到牙膏？先用中号包的装载全景回答第一个问题，再用前袋和网袋近景回答第二个。两类搜索意图分开记录，优先保留能稳定带来订单的那一组。',
            'Picture a traveler packing the night before a trip. Will a shaver and face wash fit together? Can they reach the toothpaste at the hotel? Show the packed medium bag first, then the front zip and mesh pockets. Track the two search intents separately and favor the one that produces consistent orders.'),
          t('确认落地页指向黑色中号单件，检查到手价、配送承诺、库存和广告资格。主图只展示洗漱包，装载图交代用品另备。若买家看到的是其他尺寸或套装，先修正变体再测试竞价。',
            'Check that the detail page opens on a single black medium bag. Verify price, delivery promise, stock and ad eligibility. Show the bag alone in the main photo and identify toiletries as props in the packing shot. Fix any size or bundle mismatch before testing bids.')
        ]
      },
      {
        title:t('Sponsored Products 投放顺序', 'Sponsored Products targeting sequence'),
        paragraphs:[
          modes[c.mode] || t('先选定本轮的定向方式。', 'Pick the targeting method for this round.'),
          t('预算有限时，一轮集中验证一个问题。缺少搜索历史可先做自动探索，积累搜索词报告后再筛选精准词。已有足够订单记录则先验证有效词。增加新活动时，从原预算中划拨，避免重复占用日预算。',
            'Test one question at a time on a limited budget. Start with automatic discovery if there is no history. If orders already exist, validate proven terms first. Fund additional campaigns by reallocating the current daily budget.')
        ],
        headers:[t('可选方式', 'Option'),t('要回答的问题', 'Question'),t('怎么处理结果', 'Next step')],
        rows:[
          [t('自动定向', 'Automatic'),t('买家用什么词找包？', 'How do buyers describe it?'),t('下载搜索词报告，将多次成交且达标的查询单列测试。', 'Export search terms and isolate repeat converters within cost limits.')],
          [t('手动关键词', 'Keywords'),t('分区需求值多少竞价？', 'What is pocket intent worth?'),t('精准词控制成本，词组找新需求。广泛匹配只在能单独跟踪时尝试。', 'Control cost with exact and explore with phrase. Isolate broad match if used.')],
          [t('手动商品定向', 'Products'),t('在哪些同类详情页有优势？', 'Which listings are a fair comparison?'),t('按相近售价和尺寸选款，比较前袋、开口和内部布局，逐个 ASIN 核算订单。', 'Match size and price. Compare access and layout, then review orders by ASIN.')]
        ]
      },
      {
        title:t('美国站关键词候选', 'US keyword shortlist'),
        paragraphs:[t('按当前投放模式选用。下表是扩展方向，不代表已有搜索量或成交。先核对在投词和否定词，再决定新增哪些词。', 'Use these ideas as candidates. Check actual demand, existing targets and exclusions before adding any term.')],
        headers:[t('买家意图','Intent'),t('候选词','Keyword'),t('建议用法','How to test')],
        rows:ideas,
        copies:candidates.length ? [{label:t('复制未列入当前词表的候选词','Copy additional keywords'),text:candidates.map(row => row[1]).join('\n')}] : []
      },
      {
        title:t('否定词与商品排除', 'Negative keywords and product exclusions'),
        paragraphs:[
          t('优先检查 clear quart bag、hard makeup case 和 shower caddy。透明液体袋、硬壳化妆箱和浴篮的结构与这款软包不同。确认完整查询偏离商品后，先做否定精准，保留其他含 travel 或 organizer 的相关查询。',
            'Review clear quart bag, hard makeup case and shower caddy. These shoppers may need a transparent pouch, rigid case or shower basket. Start with negative exact for confirmed mismatches. Keep relevant travel and organizer queries eligible.'),
          t('手动商品定向则逐个查看花费靠前的详情页。若对方在售的是大号多件套，先单独移出该目标。若尺寸接近但对方有短期促销，标记促销结束日，待价格恢复后再比较。',
            'For product targets, inspect the highest-spend detail pages. Remove mismatched oversized sets one by one. If a comparable bag is on a temporary deal, note the end date and compare again when prices normalize.'),
          t('只有一类错误需求在多个查询中反复出现，才考虑否定词组。侧提环可以提拿，不能据此承诺独立挂钩。遇到 hook 相关查询先核对购买需求，避免一次性否掉所有带 hanging 的长尾词。',
            'Reserve negative phrase for repeated mismatches across several queries. The side loop is a carry handle. Check whether shoppers need a separate hook before excluding every query that mentions hanging.')
        ]
      },
      bidReview(c),
      schedule(c, [
        [2,t('核对预算消耗和展示。若无展示，先排查可售状态、定向范围及出价，再调整一个变量。', 'Check spend and impressions. If delivery is absent, verify eligibility, reach and bids before changing one variable.')],
        [7,t('按实际搜索词或 ASIN 排序，标出无关点击、已有订单和仍在归因中的花费。只处理明确错配。', 'Sort by query or ASIN. Flag irrelevant clicks, orders and spend awaiting attribution. Resolve clear mismatches first.')],
        [Infinity,t('每周回看已完成归因的订单，比较各组每单广告费。稳定达标才转移预算，记录改动日期和原因。', 'Review settled orders weekly. Shift funds only after consistent cost performance. Log the date and reason.')]
      ]),
      {
        title:t('下一轮如何处理搜索词', 'Search-term decisions'),
        paragraphs:[
          t('把匹配方式、实际查询、点击、实付 CPC、花费、订单和归因销售额放在同一行。按同一归因窗口比较。短观察期用于筛查方向，点击稀少的词留到下一轮复核。',
            'Keep match type, actual query, clicks, paid CPC, spend, orders and attributed sales in one row. Compare equal attribution windows. Revisit sparse terms after more data accrues.')
        ],
        headers:[t('发现', 'Signal'),t('先核对', 'Check'),t('建议动作', 'Action')],
        rows:[
          [t('有展示，点击少','Views, few clicks'),t('主图是否看得出包型和尺寸','Shape and size in search results'),t('对比同页商品到手价与配送时效，先改善商品呈现。','Compare delivered prices and shipping times. Improve listing presentation first.')],
          [t('有花费，无订单','Spend, no orders'),t('查询意图和归因延迟','Intent and reporting lag'),t('消耗接近一单可用广告费就复核。相关词先降价观察，明确错配再否定。','Review near one order’s cost limit. Bid down relevant terms and exclude clear mismatches.')],
          [t('有成交，ACoS 偏高','Orders, high ACoS'),t('实付 CPC 与转化率谁变了','CPC versus conversion trend'),t('点击变贵就收紧加价，转化变差就查库存、折扣和尺寸预期。','Trim bid adjustments if clicks cost more. For conversion dips, check stock, offers and size expectations.')],
          [t('持续成交且成本达标','Repeat orders within goal'),t('库存、退货和可用预算','Stock, returns and budget'),t('单列有效词，逐步转入低效组释放的预算。下一轮观察新增订单成本。','Isolate converting terms. Move funds from weaker groups gradually and track cost per extra order.')]
        ]
      }
    ];
  }


  function returnReview(c) {
    const { t, money, price, roi, available, ratio, budget } = c;
    const paragraphs = [];
    if (positive(roi) && positive(budget)) {
      paragraphs.push(t(`若用完观察期预算 ${money(budget)}，按目标 ROI ${roi.toFixed(2)}× 倒推，平台口径成交额需达到 ${money(budget * roi)}。这是一条考核线，实际花费变化时按实付金额重新计算。`,
        `At full planned spend of ${money(budget)}, a ${roi.toFixed(2)}× target requires ${money(budget * roi)} in reported gross revenue. Recalculate this benchmark using actual spend when delivery changes.`));
    } else {
      paragraphs.push(t('先确定目标 ROI、观察天数与日预算。缺少历史订单时，参考店铺后台的建议区间，同时核对利润空间。',
        'Set the ROI target, duration and daily budget. With little order history, compare the suggested settings in Seller Center with unit margins.'));
    }
    if (positive(available) && positive(price) && positive(ratio)) {
      paragraphs.push(t(`扣除单件综合成本、平均佣金和目标利润后，每件可承担广告费 ${money(available)}，对应收入花费比约 ${ratio.toFixed(2)}×。按实收复核时，扣除退款、寄样、运费和固定合作费用。已计入成本或已结算扣减的项目只算一次。`,
        `After unit costs, expected commission and planned profit, the ad allowance is ${money(available)} per unit. That implies a revenue-to-spend ratio of about ${ratio.toFixed(2)}×. Deduct refunds, samples, shipping and fixed fees from receipts once, avoiding costs already included above.`));
      if (positive(roi)) {
        const gap = Math.round((price / roi - available) * 100) / 100;
        paragraphs.push(gap > 0
          ? t(`假设一单一件、按当前售价成交，若仅达到设定 ROI，每单摊到的广告费约 ${money(price / roi)}，比上述空间多 ${money(gap)}。加预算前先核对实际结算与自然单占比。`,
              `Assuming one unit at the listed price, meeting the ROI target would imply about ${money(price / roi)} per order, ${money(gap)} over the allowance. Check settlement data and organic share before raising spend.`)
          : t('按当前售价和单件订单估算，目标对应的平均花费在可用范围内。仍要结合实际订单增长判断是否值得加预算。', 'For a single unit at the listed price, the target implies a cost within the allowance. Check actual order growth before increasing spend.'));
      }
    } else {
      paragraphs.push(Number.isFinite(available) && available <= 0
        ? t('每单没有剩余广告空间。先复核售价、佣金与单件成本，暂停追加预算。', 'No unit margin remains for ads. Review price, commission and costs before allocating more spend.')
        : t('补齐售价、成本、预留利润和佣金条件后，再判断每单能承担多少广告费。', 'Confirm the price, costs, planned profit and commission terms before setting a per-order cost limit.'));
    }
    paragraphs.push(t('Product GMV Max 将活动期内所选商品的自然和付费成交都计入报表。平台 ROI 达标仍需单独核算利润。选取价格、库存和促销相近的历史时段，对照全店该款成交与净收益，避免把自然销量全部归给广告。',
      'Product GMV Max includes paid and organic orders for promoted products during the campaign. Reconcile profit separately. Compare total product sales and net contribution against a period with similar pricing, stock and promotions. Organic demand can lift reported ROI.'));
    return {title:t('投放目标与单件利润', 'Delivery target and unit margin'), paragraphs};
  }

  function tiktok(c) {
    const {t} = c;
    const posts = count(c.posts), creators = count(c.authorized);
    const hooks = [
      [t('周末打包', 'Weekend packing'), 'Pack with me for a weekend getaway.', t('先摊开旅行瓶和剃须刀，再俯拍装包、拉合、放入行李箱。看观众是否看完装包过程。', 'Lay out travel bottles and a shaver. Pack, zip and place the bag in a suitcase. Track retention through the packing sequence.')],
      [t('快速取物', 'Quick access'), 'Where did my toothpaste go?', t('主仓保持关闭，从前袋取出牙膏。保留拉链声，比较前两秒留存和商品点击率。', 'Leave the main zip closed and take toothpaste from the front. Keep the zipper sound. Check two-second retention and product click rate.')],
      [t('容量实测', 'What fits'), 'Here’s what fits in my travel toiletry bag.', t('用同一机位拍全套自备物品和闭合后的包，标注尺寸。观察商品点击后的成交。', 'Use one angle for personal items and the zipped bag. Show dimensions. Check conversions after product clicks.')],
      [t('酒店台面', 'Hotel sink'), 'This is all the counter space I have.', t('保留水池边缘作为参照，展示打开后剩余台面。汇总买家对收纳和尺寸的追问。', 'Keep the sink edge in frame and show the open bag beside it. Collect questions about fit and footprint.')],
      [t('健身洗浴', 'Gym routine'), 'What do I pack for a post-workout shower?', t('从健身包里拿出洗漱包，把小瓶分别归位。单独检查这条健身主题视频的商品点击与转化。', 'Take the kit from a gym bag and put the travel bottles back in their pockets. Compare product clicks and conversion for this use case.')]
    ];
    return [
      {
        title:t('先验证取物，再测试装载', 'Test quick access against packing capacity'),
        paragraphs:[
          t('首轮只比较两种购买理由。第一条从出差到店、急着取牙膏切入，第二条从周末装包、担心放不下剃须刀切入。让买家在开头就看到黑色中号包和一个完整动作，随后给出近景证明。',
            'Compare two purchase motives first. Start one cut at hotel arrival with a quick reach for toothpaste. Open the other with a weekend traveler fitting a shaver. Show the black medium bag in action immediately, followed by a close-up.'),
          t('两条片沿用同一商品链接、价格、优惠和结尾，尽量保持时长与发布时间接近。平台会动态分配流量，先比较同一时段的有效曝光和点击，再选方向复拍。流量悬殊时暂缓下结论，等第二轮验证。',
            'Keep the product link, price, offer and ending constant. Use comparable lengths and posting times. Delivery is automated, so compare impressions and clicks in the same window. If exposure differs sharply, retest before choosing a direction.')
        ]
      },
      {
        title:t('核对能用于投放的内容', 'Confirm eligible posts'),
        paragraphs:[
          t(`已发布并关联链接的自营内容 ${posts} 条，已选且授权覆盖观察期的达人视频 ${creators} 条。逐条检查商品锚点、账号、音乐和广告授权，再到店铺后台核对实际可用状态。`,
            `${posts} published seller posts with links and ${creators} selected creator videos with rights covering the period. Verify product links, accounts, music rights and ad permissions in Seller Center.`),
          posts + creators === 0
            ? t('先完成一条自营装包视频和一条前袋取物视频的发布与挂品。排期里的待拍选题不能计作可投原帖。检查商品卡信息、变体库存和配送时效后再安排首轮。',
                'Publish and link a packing video and a front-pocket video first. Scheduled concepts do not count as live posts. Check the product card, variant stock and shipping before launch.')
            : t('把原帖链接、内容角度、发布日期和可用截止日列在一起。只保留与当前商品匹配的内容，授权撤销或到期后及时移出并复核平台状态。',
                'Record each post URL, angle, publication date and license expiry. Keep matching product posts only. Remove expired or revoked assets and verify their status on the platform.')
        ],
        headers:[t('来源','Source'), t('检查重点','What to verify'), t('处理方式','Action')],
        rows:[
          [t('商品卡','Product card'), t('首图、规格与到手价','Image, size and final price'),t('确认链接落在黑色中号单件，避免让买家误以为瓶罐随附。','Link to one medium black bag. Make clear that toiletries are props.')],
          [t('自营原帖','Owned post'),t('前两秒能否看懂动作','First two seconds'),t('先放取物或拉合画面，删掉冗长片头。静音播放也要看得懂。','Open on the reach or zip. Trim introductions and check the clip on mute.')],
          [t('达人原帖','Affiliate post'),t('真实体验与使用授权','Experience and usage rights'),t('优先复看有商品点击或成交的原帖。另行确认广告用途、期限、剪辑权与佣金约定。','Review posts with clicks or orders first. Confirm paid usage, duration, editing rights and commission separately.')]
        ]
      },
      {
        title:t('五个美区短视频切入点', 'Five concepts for US shoppers'),
        paragraphs:[
          t('先从现有成片中找主仓装载、网袋放瓶和前袋收纳的真实画面。缺少的动作单独补拍。每条视频只回答一个购物问题，新的场景分批加入。',
            'Start with existing footage of packing, mesh pockets and the front compartment. Film missing actions separately. Answer one shopping question per video and introduce new settings in batches.')
        ],
        headers:[t('测试方向', 'Angle'), t('英文开场','Opening line'), t('拍摄和观察重点', 'Shot and evaluation')],
        rows:hooks,
        copies:[{label:t('复制英文开场','Copy opening lines'),text:hooks.map(row => row[1]).join('\n')}]
      },
      {
        title:t('两条可直接试拍的脚本', 'Two scripts to film first'),
        paragraphs:[
          t('建议每条约 18 秒。前 2 秒抛出问题，第 3–8 秒用手部动作回答，第 9–15 秒展示内袋或主仓，最后给出完整包型与商品入口。用实际能装下的物品，拉链自然闭合，全程避免夸大容量。',
            'Aim for about 18 seconds. Pose the problem in the first two seconds, show the action in seconds 3–8, and reveal the interior in seconds 9–15. End on the whole bag and shopping link. Use items that fit with the zipper closing freely.'),
          t('达人用自己的语言表达真实体验。有寄样或佣金合作时，在视频中清楚说明实际关系。展示提环时拍提取动作，功能描述以画面能验证的内容为限。',
            'Let creators describe their own experience. Clearly disclose gifted products or commissions in the video when applicable. Show the loop as a carry handle and keep claims grounded in what viewers see.')
        ],
        copies:[
          {label:t('前袋取物 · 英文口播','Quick access · voiceover'), text:'Where did my toothpaste go? Right here. I keep it in the front pocket so I can grab it without unpacking. My little bottles stay in the mesh pockets inside. Tap the product link to see the layout.'},
          {label:t('周末打包 · 英文口播','Weekend packing · voiceover'), text:'Pack with me for a weekend getaway. My travel bottles go along the sides, and my shaver fits in the middle. Zip it up, grab the side handle, and it’s ready for the suitcase. Tap to check the size.'}
        ]
      },
      returnReview(c),
      schedule(c, [
        [3, t('设定前先核对近期同款的非直播成交和广告费。除缺货、授权或异常消耗外，尽量让目标 ROI 保持三个完整自然日，记录每日消耗和曝光。', 'Check recent non-LIVE revenue and spend for the item. Aim to hold the ROI target for three full days unless stock, rights or abnormal spend require action. Record daily costs and impressions.')],
        [7, t('对照两类开场的付费观看、商品点击与点击转化。先修正最薄弱的一步，保留原素材作参照，避免同时改预算和 ROI。', 'Compare paid views, product clicks and conversion for both openings. Improve one weak step and keep the original for comparison. Change budget and ROI separately.')],
        [Infinity, t('每周查看广告花费、该款总成交、佣金和退款。利润和库存都能支撑时再规划扩量，每轮保留一条稳定内容作参照。', 'Reconcile weekly spend, total product sales, commission and refunds. Scale only with margin and stock to spare. Keep a consistent reference clip each round.')]
      ]),
      {
        title:t('素材复盘与预算取舍', 'Creative review and budget decisions'),
        paragraphs:[
          t('使用同一商品、同一时段的付费素材指标。逐条核对 2 秒和 6 秒观看率、商品广告点击率及广告点击转化率。订单与收入按相同口径比较，避免把达人、内容和活动报表中的同一笔订单重复相加。',
            'Compare paid creative metrics for the same product and period. Review two- and six-second view rates, product ad click rate and ad conversion rate. Reconcile orders across creator, content and campaign reports so each sale is counted once.')
        ],
        headers:[t('观察结果', 'Signal'), t('排查顺序', 'First check'), t('下一步', 'Next step')],
        rows:[
          [t('消耗不足','Low spend'),t('商品资格、授权、素材、ROI','Eligibility, rights, creative and ROI'),t('先补可用素材。目标高于历史表现时，核算利润后再试调，暂缓追加预算。','Add eligible posts. If the target exceeds past results, check margins before adjusting it. Hold the budget.')],
          [t('开头流失快','Early drop-off'),t('2 秒与 6 秒观看率','Two- and six-second views'),t('首帧换成取物结果。若观众看过开头却很快离开，把装袋过程提前。','Lead with the item coming out. If viewers leave after the hook, bring packing forward.')],
          [t('看完却少点击','Views, few clicks'),t('商品出现时机和购买入口','Product reveal and shopping link'),t('补充合包前后的对照，结尾引导查看具体尺寸或内袋布局。','Show the packed and zipped bag. Invite viewers to check dimensions or pocket layout.')],
          [t('点击多，成交少','Clicks, few sales'),t('变体、运费与预期','Variant, shipping and expectations'),t('检查商品页是否延续同款同色、价格和配送承诺。先修正跳转或页面偏差。','Check the linked color, price and delivery promise. Correct any landing-page mismatch first.')],
          [t('消耗接近预算','Spend near budget'),t('增量订单、结算利润、可售库存','Order lift, margin and stock'),t('连续可比时段都有利润且库存充足，再小幅加预算并复核下一轮。','Increase gradually only after profitable comparable periods with adequate inventory. Recheck the next window.')]
        ]
      }
    ];
  }

  window.FC12PromotionAds = c => c.tt ? tiktok(c) : amazon(c);
})();
