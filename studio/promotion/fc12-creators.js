// The promotion planner invokes this module only for the FC-12 listing.
// English outreach remains in the recipient's language in every seller locale.
(() => {
  'use strict';

  const angles = [
    {
      niche: ['短途旅行', 'Weekend travel'],
      fit: ['常拍两晚出行、随身行李清单，评论里有人问“到了先拿什么”', 'Carry-on and weekend packing videos with questions about arrival routines'],
      pitch: 'Show how you grab your toothpaste from the front pocket after a late flight.',
      hook: 'What’s the first thing you unpack after a late flight?',
      opener: 'Open your suitcase by the bathroom door. Leave the rest of your clothes packed.',
      demo: ['从行李箱提起洗漱包，主仓保持拉好，从前袋取出小支牙膏。', 'Lift the kit out of your suitcase. Reach for a small tube of toothpaste in the front pocket while the top stays zipped.'],
      signal: ['有人追问前袋还能装什么，下一条实测小梳子。', 'If people ask what else fits up front, try a small comb next.'],
      ending: 'What would you put in the front pocket?'
    },
    {
      niche: ['极简收纳', 'Minimalist organization'],
      fit: ['擅长俯拍整理，能把同一套物品完整拍进画面', 'Overhead organizers who show every item before and after packing'],
      pitch: 'Show how one tiny bottle goes from hiding under your things to a mesh pocket.',
      hook: 'Which bottle always disappears at the bottom of your bag?',
      opener: 'Start with one small bottle tucked behind your larger toiletries.',
      demo: ['同一只小瓶先放主仓中央，再移入侧边网袋。保持机位不变，拍清瓶盖的位置。', 'Move that same bottle from the center into one of the three open mesh pockets. Keep the camera still so we can see its cap.'],
      signal: ['若观众问网袋深度，下次连同瓶高一起展示。', 'If viewers ask about pocket depth, show the bottle height in the next clip.'],
      ending: 'Which little bottle would get its own spot?'
    },
    {
      niche: ['酒店商务', 'Business trips & hotels'],
      fit: ['有真实酒店入住、早班机或出差晨间内容，能拍窄台面', 'Hotel check-ins and early flights with real bathroom counter footage'],
      pitch: 'How much space is left on a hotel sink when you open the bag? Show us from above.',
      hook: 'How much room do you get on a hotel sink?',
      opener: 'Show the whole sink from above, including the space beside the faucet.',
      demo: ['把包放在水槽一侧，打开主仓取出洁面乳，固定机位展示剩下的台面。', 'Place the kit next to the sink, open it and take out your face wash. Hold the wide shot so we can see how much counter space is left.'],
      signal: ['若问题集中在尺寸，补拍尺子和闭合包体同框。', 'If size is the main question, film a ruler beside the closed kit.'],
      ending: 'What do you leave out on the counter overnight?'
    },
    {
      niche: ['男士护理', 'Men’s grooming'],
      fit: ['经常分享出差剃须用品，能说明工具尺寸与实际装法', 'Grooming routines that show the size and placement of travel gear'],
      pitch: 'Pack your shaver and show where its smallest accessories go.',
      hook: 'Can I pack my shaver and still find the small stuff?',
      opener: 'Lay out your shaver, comb and a small grooming accessory beside the open bag.',
      demo: ['剃须刀放主仓，小配件放进带拉链的长网袋。合包后重新打开取出配件。', 'Put your shaver in the main compartment and a small accessory in the long zippered mesh pocket. Close the kit, then reopen it and retrieve the accessory.'],
      signal: ['若观众问机型能否放下，说明实测设备的尺寸。', 'Answer fit questions with the dimensions of the device you actually packed.'],
      ending: 'Which grooming tool takes up the most room in your kit?'
    },
    {
      niche: ['健身', 'Gym routines'],
      fit: ['能拍通勤与健身切换场景，有真实训练后整理习惯', 'Gym-to-work routines with a practical packing sequence'],
      pitch: 'Show us what you take from your gym bag when you’re heading straight to work.',
      hook: 'What comes out of my gym bag before I head to work?',
      opener: 'Start with your gym bag open on a bench and your work clothes beside it.',
      demo: ['把洗漱包从运动包单独提出来，拿出随身洗护品，用后装回再拉好。', 'Take just the kit out of your gym bag. Show the toiletries you use, put them back and zip it closed.'],
      signal: ['若健身人群点击多、成交少，先查是否有人误以为有独立湿区。', 'If clicks outpace orders, check whether viewers expected a separate wet compartment.'],
      ending: 'What’s the one item you always repack after the gym?'
    }
  ];

  const language = c => c.t || ((zh, en) => c.en ? en : zh);
  const niches = c => angles.map(a => language(c)(...a.niche));
  const valid = n => Number.isFinite(n) && n >= 0;
  const quantity = n => valid(n) && Number.isInteger(n);
  const commission = c => valid(c.rate) && c.rate <= 100;
  const cents = n => Math.round((n + Number.EPSILON) * 100);
  const amount = (c, n) => Number.isFinite(n) ? (c.money ? c.money(n) : '$' + n.toFixed(2)) : '—';
  const brand = c => c.brand?.trim() || 'Vorspack';
  const product = c => brand(c) + ' medium black travel toiletry bag';
  const greeting = (c, i) => {
    const handle = c.people?.[i]?.handle?.trim();
    return handle ? 'Hi ' + handle + ',' : 'Hi there,';
  };
  const pieces = (lines, sep = '\n\n') => lines.filter(Boolean).join(sep);
  const date = value => {
    if (!/^\d{4}-\d\d-\d\d$/.test(value)) return '';
    const day = new Date(value + 'T00:00:00Z');
    if (!Number.isFinite(+day) || day.toISOString().slice(0, 10) !== value) return '';
    return day.toLocaleDateString('en-US', {month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC'});
  };
  const shipping = c => quantity(c.sample) && c.sample > 0;
  const baseFee = c => c.tt
    ? (commission(c) && c.rate > 0
      ? 'We’re offering ' + c.rate + '% commission on qualifying TikTok Shop sales.'
      : 'Can we agree on the TikTok Shop commission before you commit?')
    : (valid(c.fee) && c.fee > 0
      ? 'Our proposed fee is ' + amount(c, c.fee) + ' for one original post on your channel.'
      : 'What would you charge for one original post on your channel?');
  function fee(c) {
    const offer=c.tt&&c.rate===0?'We propose no sales commission.':
      !c.tt&&c.fee===0?'This proposal has no fixed fee.':baseFee(c);
    return offer+(c.tt&&c.fee>0?' The fixed fee is '+amount(c,c.fee)+'.':
      !c.tt&&c.rate>0?' Eligible attributed sales earn '+c.rate+'% commission.':'');
  }
  function sampleTerms(c) {
    if (shipping(c)) return c.sample === 1 ? 'We can send you a complimentary sample.' : 'We can send you ' + c.sample + ' complimentary samples.';
    if (c.sample === 0) return 'We’re looking for creators who already own this exact bag.';
    return 'Let’s confirm whether you’ll need a sample before scheduling.';
  }
  const deadline = c => date(c.due) ? 'Could you share a draft by ' + date(c.due) + '?' : 'When could you share a draft?';
  const format = c => c.tt ? 'one shoppable TikTok' : 'one original post on your own social channel';
  const checkout = c => c.tt
    ? 'Tag the medium black bag in TikTok Shop and check that the product card opens the right item.'
    : 'Use the approved Amazon US product link. Keep the post on your own channel. We’re not requesting a customer review.';
  const disclosure = c => {
    const statements = [
      shipping(c) && brand(c) + ' sent me this bag for free.',
      c.tt && commission(c) && c.rate > 0 && 'I may earn a commission if you buy through my link.',
      !c.tt && valid(c.fee) && c.fee > 0 && brand(c) + ' paid me to create this post.'
    ];
    if (!statements.some(Boolean)) return 'Disclose the actual terms of this partnership clearly at the start, on screen and aloud if you speak.';
    return 'Disclose the actual partnership at the start, on screen and aloud if you speak. If accurate, you could say “' + pieces(statements, ' ') + '”';
  };

  function invite(c, i) {
    if (c.cc && !c.tt) return cc(c);
    const angle = angles[i] || angles[0];
    return pieces([
      greeting(c, i),
      'Would you feature the ' + product(c) + ' in ' + format(c) + '?',
      fee(c) + ' ' + sampleTerms(c),
      angle.pitch + ' Make it your own.',
      'Please share your honest take and disclose our partnership. Ads and edits need separate approval.',
      deadline(c),
      'Thanks,\n' + brand(c)
    ]);
  }

  function brief(c, i) {
    if (c.cc && !c.tt) return cc(c);
    const angle = angles[i] || angles[0];
    return pieces([
      'Creative brief · ' + product(c),
      'We’d like ' + format(c) + '. ' + (c.tt ? 'Aim for 20–25 seconds in vertical 9:16.' : 'A short video or a four-image sequence works well.') + ' Use your own words and share your honest experience.',
      disclosure(c),
      pieces([
        (c.tt ? '0–3s' : 'Frame 1') + ' · ' + angle.opener + ' Try “' + angle.hook + '”',
        (c.tt ? '3–12s' : 'Frame 2') + ' · ' + angle.demo[1],
        (c.tt ? '12–18s' : 'Frame 3') + ' · Hold a close-up of that pocket or compartment, then pull back to show the entire kit beside your own toiletries.',
        (c.tt ? '18–25s' : 'Frame 4') + ' · Give one honest takeaway. You might ask “' + angle.ending + '”'
      ], '\n'),
      'Show the bag as sold. Toiletries and accessories are your own. The side loop is a carry handle. Avoid waterproofing, leak protection, airline approval or universal fit claims. Please use audio cleared for this post.',
      checkout(c),
      (date(c.due) ? 'Proposed draft date · ' + date(c.due) + '. ' : '') + 'Please send a preview for a product and link check, then the live URL after posting. We’ll ask separately before any paid use, editing or reposting.'
    ]);
  }

  function cc(c) {
    return pieces([
      'A weekend packing routine with the ' + product(c),
      'How do you stay organized at a small hotel sink? Show what you personally pack for a short trip. An overhead shot can show the three open mesh pockets and the long zippered mesh pocket. Or leave the main zip closed and take your comb out of the front pocket.',
      'Please show the medium black version. The bag comes on its own. Mention only features you have tried and keep your honest opinion. Avoid claims about waterproofing or airport approval.',
      commission(c) && c.rate > 0 ? 'The campaign offers a ' + c.rate + '% bonus commission on qualifying sales during the active campaign, subject to the campaign terms.' : 'Please check the campaign terms for eligible products, dates and the bonus commission.',
      'Use your Amazon affiliate link for the featured item. Clearly disclose the sponsorship and commission where people see the recommendation. In video, include the disclosure on screen and in your spoken introduction. Follow Amazon’s required affiliate disclosures.',
      'This campaign is for original creator content. Please do not submit a customer review. Contact us separately about samples or any additional usage rights.'
    ]);
  }

  function messages(c, selected) {
    const t = language(c);
    const hi = greeting(c, selected.length === 1 ? selected[0] : -1);
    const message = (label, ...body) => ({label, text: pieces([hi, ...body])});
    return [
      message(t('初邀后未回复', 'Follow-up after first contact'),
        'Just checking whether the ' + product(c) + ' would fit an upcoming packing or grooming post. ' + fee(c) + ' ' + sampleTerms(c),
        'Would it help if I sent a few photos of the inside pockets? If the timing isn’t right, no worries at all.'),
      message(t('确认合作条件', 'Confirm the collaboration'),
        'Thanks for your interest! Can we confirm ' + format(c) + ' featuring our medium black toiletry bag? ' + fee(c) + ' ' + sampleTerms(c),
        'Please keep the partnership disclosure visible and share your own experience. This covers the original post only. We’ll discuss ads, edits or reposts separately.',
        deadline(c) + ' Please confirm the posting window and any changes you’d like before we move ahead.'),
      shipping(c)
        ? message(t('寄样通知 · 发货后', 'Sample dispatch · after shipment'),
          'Your ' + brand(c) + ' sample shipment is on the way. Please let me know when it arrives and confirm you received the medium black version. If the color, size or condition differs, please hold off on filming and let me know.',
          'Take some time to try it with your own routine. If delivery changes your filming schedule, what draft date would work better?')
        : message(t('拍摄前核对款式', 'Confirm the product before filming'),
          'Could you confirm that you have the ' + product(c) + ' with the front zip pocket? If you have a different version, please hold off on filming so we can check the correct item and link together.'),
      message(t('跟进内容交付', 'Check on the draft'),
        'How is the shoot going? ' + (date(c.due) ? 'Is ' + date(c.due) + ' still workable for a preview?' : 'When would you be able to share a preview?') + ' We’ll check the item, disclosure and link, and leave the opinion in your own words.',
        'If it’s already live, please send the post URL. If anything is holding you up, let me know how we can help.'),
      message(t('广告授权与下一期合作', 'Request ad rights and discuss a follow-up'),
        'Would you be open to a separate paid-use license for your ' + brand(c) + ' post? We’d like to test the original cut in ' + (c.tt ? 'US TikTok Shop ads' : 'US social ads on the original platform') + ' for 30 days from an agreed start date. Could you share your rate and any restrictions on the audio or footage?',
        'We’ll wait for written terms and platform permission before running anything. Editing and cross-posting would need your separate approval.',
        'Separately, would you be interested in a follow-up answering a viewer question about what fits in the bag? Please quote that post on its own.')
    ];
  }

  // A commissionable unit incurs the full rate, not the store-wide blended commission.
  function economics(c, selected) {
    const t = language(c);
    const count = selected.length;
    const unit = c.price > 0 && commission(c) ? cents(c.price * c.rate / 100) : null;
    const margin = c.price > 0 && valid(c.cost) && valid(c.profit) && (!c.tt || unit !== null)
      ? cents(c.price) - cents(c.cost) - cents(c.profit) - (c.tt ? unit : 0) : null;
    const fixed = c.commitments.fixed;
    const samples = c.commitments.samples===null?'—':t('已选方向合计 '+c.commitments.samples+' 件',c.commitments.samples+' units across selected creators');
    const room = margin === null ? t('补全售价、综合成本、目标利润和合作费率后再估算。', 'Complete the price, unit costs, target profit and compensation terms first.')
      : margin <= 0 ? t('本单已无余量覆盖额外开支。先调整合作条件或成本，再加寄样名额。', 'No room remains for additional expenses at this target. Revisit the terms or costs before sending more samples.')
      : t('先把本批固定支出除以 ' + amount(c, margin / 100) + '，向上取整，得到覆盖固定投入所需的净件数。若叠加广告，先从每件余量扣掉实际分摊的广告费。',
        'Divide the batch’s fixed expenses by ' + amount(c, margin / 100) + ' and round up for the net units needed to cover them. For paid distribution, deduct ad cost per unit from that allowance first.');
    return {
      title: t('寄样与单件回收测算', 'Sample budget and unit economics'),
      paragraphs: [
        c.tt ? t('对达人带来的每件计佣商品按完整佣金率估算。店铺的预计计佣占比用于整体预算，不能拿来打折这笔佣金。若广告订单有单独费率，分开计算。',
          'Apply the full creator rate to each commissionable unit. Use commissionable order share only for store-wide planning. Calculate ad orders separately if a different rate applies.')
          : t('约稿费按每位交付一条原创内容计入固定支出。先对齐付款节点、修改次数与授权报价。若另有联盟费用，须从每件余量扣除。',
            'Budget one commissioned post per person. Agree on payment milestones, revisions and licensing fees. Deduct any additional affiliate fees from the unit allowance.'),
        room
      ],
      headers: [t('预算项', 'Item'), t('当前测算', 'Estimate'), t('结算时核对', 'Reconciliation')],
      rows: [
        [t('计划寄样', 'Sample units'), samples, t('用样品进货成本、包装和实付邮费记账，避免按零售价计费或重复扣除履约费。', 'Use actual sample cost, packaging and postage. Avoid retail value or duplicate fulfillment costs.')],
        c.tt ? [t('默认佣金示例', 'Default commission example'), unit === null ? '—' : amount(c, c.price) + ' × ' + c.rate + '% ≈ ' + amount(c, unit / 100),
          t('按售价估算，结算时用实际计佣基数和退款调整。', 'Replace list price with the actual commission basis and refund adjustments.')]
          : [t('约稿费合计', 'Total fee'), fixed === null ? '—' : amount(c, fixed / 100), t('仅已确认的交付范围计费。单列素材授权、额外版本和加急费用。', 'Separate agreed post fees from licensing, extra edits and rush charges.')],
        [t('默认条件下的单件余量', 'Unit allowance at default terms'), margin === null ? '—' : amount(c, margin / 100),
          c.tt ? t('售价扣除综合成本、目标利润和本单佣金。', 'Price less unit costs, target profit and commission.') : t('售价扣除综合成本和目标利润。', 'Price less unit costs and target profit.')]]
    };
  }

  function directions(c) {
    const t = language(c);
    return {
      title: t('先用一个取物动作验证购买动机', 'Start with one reason to reach for the bag'),
      paragraphs: [
        t('主推黑色中号洗漱包。首轮建议选“下飞机先拿牙膏”和“小瓶埋在大瓶后面”两个日常麻烦。前者验证前袋能否打动短途旅客，后者验证网袋分区对整理人群的吸引力。只安排一位时，先看哪位达人最近的评论里有相同问题。',
          'Start with the medium black kit. Test late arrivals and small bottles lost behind larger ones. The first story tests demand for quick access, the second for visible organization. With one slot, choose the problem that already comes up in the creator’s comments.'),
        t('首轮沿用同一款式、价格和主优惠，每条只讲一个使用场景。记录发布当天库存、折扣和是否投流。不同账号的表现用来决定下一轮选题，同一位达人复拍时再单独替换开场，减少受众差异的影响。',
          'Keep the variant, price and offer consistent across the first wave. Give each post one use case. Log stock, discounts and paid distribution at launch. Use results across creators to shortlist angles, then test a new opening with the same creator to limit audience effects.')
      ],
      headers: [t('方向', 'Audience'), t('候选人特征', 'Look for'), t('必拍动作', 'Proof shot'), t('根据反馈追拍', 'Follow-up')],
      rows: angles.map(a => [a.niche, a.fit, a.demo, a.signal].map(pair => t(...pair)))
    };
  }

  function selection(c, selected) {
    const t = language(c);
    const known = selected.filter(i => c.people?.[i]?.handle?.trim()).length;
    return {
      title: t('筛选能讲清楚这只包的达人', 'Shortlist creators who can show how it works'),
      paragraphs: [
        t('当前选择 ' + selected.length + ' 个方向，已登记 ' + known + ' 位联系人的称呼或账号。每个方向先找 5 位候选，优先看 5 千至 5 万粉丝的垂直账号，再挑 1 位更大体量的账号作对照。按粉丝量分组，按实际内容表现决定寄样。',
          selected.length + ' directions selected, ' + known + ' contacts entered. Source five candidates per direction. Start with focused creators at 5K–50K followers and include a larger account for comparison. Use audience size for grouping and content quality for sample decisions.'),
        t('抽看最近 30 天的 10 条同类内容，标出置顶、抽奖与明显加热的帖子，分开记录。用自然播放中位数估计常态，逐条记下关于尺寸、取物和购买入口的真实提问。数据不足时先索取近期同类作品和汇总表现。',
          'Review ten comparable posts from the past 30 days. Separate pinned posts, giveaways and boosted content. Use median organic views and count specific questions about size, access and where to buy. Ask for comparable work and aggregate results when evidence is thin.')
      ],
      headers: [t('决策顺序', 'Check'), t('查看证据', 'Evidence'), t('处理方式', 'Decision')],
      rows: [
        [t('购买人群', 'Audience'), t('美国受众占比、英语评论、同价位出行用品的购买问题。', 'US audience share, English comments and purchase questions on similarly priced travel items.'), t('优先近期出现出行整理需求的账号。纯风景类内容先留作备选。', 'Prioritize recent packing needs. Keep scenery-only accounts in reserve.')],
        [t('画面说服力', 'Proof'), t('快进到打开、取出、拉回拉链三个动作，静音看是否能分清前袋与主仓。', 'Watch the open, retrieve and rezip sequence muted. Can you tell the front pocket from the main compartment?'), t('只有口播或远景时，先索取一条近拍作品再决定寄样。', 'For talking-head or wide shots only, ask for a close-up example before shipping.')],
        [t('成交质量', 'Sales quality'), c.tt ? t('同类挂车内容的商品点击、成交件数和退款原因。', 'Product clicks, units and return reasons on comparable shoppable posts.') : t('同类带链内容的外链点击、归因订单与退款情况。', 'Outbound clicks, attributed orders and returns on comparable posts with links.'),
          t('按相同时间窗口看点击到成交的变化。缺少可比数据时，先试一条，不预购系列。', 'Compare clicks and orders over equal windows. Buy one test before a series when data is missing.')],
        [t('交付能力', 'Reliability'), t('近期履约记录、拍摄排期、合作披露和音频来源。', 'Delivery history, production dates, sponsorship disclosures and audio source.'), t('交期冲突、链接不合规或无法说明素材来源，暂缓合作。', 'Hold if timing, links or rights cannot be confirmed.')]
      ]
    };
  }

  function schedule(c) {
    const t = language(c);
    const due = date(c.due);
    return {
      title: t('邀约与交付节奏', 'Outreach and delivery'),
      paragraphs: [
        c.tt ? t('在 TikTok Shop 联盟中心先核对当前可邀账号、佣金、样品政策、交付形式与商品链接。根据实际可寄数量分批邀请，把同一天能审核、能发货的名额留给匹配度最高的创作者。',
          'In TikTok Shop Affiliate Center, confirm available invitations, commission, samples, content type and product link. Batch invitations to match fulfillment capacity and reserve the first slots for your strongest candidates.')
          : t('站外约稿先核对账号归属、发布媒介、可点击的商品入口和报价。符合条件时每位使用独立的 Amazon Attribution 链接，把站外内容与站内广告分开追踪。',
            'For commissioned social posts, confirm account ownership, placement, a clickable product destination and pricing. If eligible, assign individual Amazon Attribution links and report external posts separately from marketplace ads.'),
        t('以下为建议跟进节奏。按实际签收、平台任务期限和双方确认的档期调整。', 'Adjust this cadence to delivery, platform deadlines and the creator’s confirmed schedule.')
      ],
      headers: [t('时点', 'Timing'), t('商家动作', 'Your action'), t('推进条件', 'Move forward when')],
      rows: [
        [t('首日联系', 'First contact'), t('引用一条确实看过的作品，说明为什么适合拍这个动作。附一张能看清前袋或网袋的图，写清报酬和样品条件。', 'Mention a specific post you have watched. Explain the connection and include one detail photo, compensation and sample terms.'), t('对方愿意实拍，确认款式、内容形式和日期。', 'The creator agrees to a hands-on demo, format, item and timing.')],
        [t('48–72 小时后', '48–72 hours later'), t('未读或未回复的只补一次简讯。记录拒绝原因，报价不合适时先缩小交付范围。', 'Send one reminder for unanswered invitations. Note declines and narrow the scope if rates exceed budget.'), t('未确认前不寄样，仍无回复则转向候补人选。', 'Wait for acceptance before shipping. Move to a backup if there is no reply.')],
        shipping(c)
          ? [t('确认后至签收', 'Acceptance to receipt'), t('核对黑色中号和收件方式，记录寄出日与物流单号。签收后确认外观、拉链、网袋和可拍日期。', 'Check the medium black variant and delivery method. Log dispatch and tracking. Confirm condition, zippers, pockets and shoot date upon receipt.'), t('错发、破损先处理。签收延迟时同步顺延排期并核对平台期限。', 'Resolve damage or wrong items first. Reconfirm timing and platform deadlines after a delay.')]
          : [t('确认后', 'After acceptance'), t('先确认对方手中款式，核对包身正面和内部网袋照片，再约拍摄时间。', 'Confirm the actual variant with a photo of the front and inside before scheduling.'), t('款式一致且商品链接对应同一规格。', 'The physical item matches the linked variant.')],
        [due ? t('拟交稿 ' + c.due, 'Draft · ' + due) : t('交稿日前两天', 'Two days before the draft'), t('提前两天集中确认一次进度。收稿后统一汇总事实、披露和链接问题，保留达人原话与真实体验。', 'Check in two days before delivery. Consolidate product, disclosure and link corrections in one reply. Preserve the creator’s honest view.'), t('确认发布时间，发布后回填原帖链接、实际费用与授权状态。', 'Agree on posting time. File the live URL, actual cost and permissions after publication.')]
      ]
    };
  }

  function review(c) {
    const t = language(c);
    return {
      title: t('交稿验收与使用权', 'Review the post and confirm rights'),
      paragraphs: [
        t('第一遍静音看画面。开头让人看到一个具体麻烦，中段连续拍清“物品放在哪、手从哪取”，结尾保留一次完整的包体对照。若遮挡关键动作，只补拍缺失的近景，不要求重拍整条。',
          'Watch once on mute. Look for a real problem at the start, an uninterrupted view of where the item goes and how it comes out, then a full view of the kit. Request just the missing close-up if a hand obscures the action.'),
        t('第二遍对照商品页。里面是三个开放网袋和一个带拉链的长网袋，正面拉链袋单独计算。侧面是提环。洗护品仅用于展示，不随包附送。删去未经验证的防漏、全部机型通用或机场通行承诺。',
          'Check against the listing. Three open mesh pockets and one long zippered mesh pocket are inside. The front zip pocket is separate. Show the side loop as a handle. Toiletries are props. Remove unsupported claims about leaks, universal fit or airport clearance.'),
        t('第三遍核对发布条件。清楚说明赠品、报酬或佣金关系，按实际合作方式披露。视频开头让观众能直接看见，有口播时也说清楚。用手机打开商品入口，确认落到黑色中号且可售。',
          'Check that gifts, payment or commissions are disclosed accurately and prominently at the start of the content, including spoken disclosure when applicable. Open the link on mobile and verify the medium black option is in stock.'),
        c.tt ? t('同意发布与允许投流分开记录。申请美国站广告使用权时列明原帖、起止日、地区、费用和音频许可。只有授权覆盖整个投放期且后台仍有效，才把原帖加入广告候选。撤回或到期立即移除。剪辑和跨平台发布分别征得同意。',
          'Record organic posting and paid use separately. Document the original post, US territory, dates, fee and music rights. Include only posts authorized in the platform for the full ad window. Remove expired or revoked items. Clear edits and other channels separately.')
          : t('不得以寄样、稿费或奖励佣金换取买家评价。原帖、品牌转载、剪辑和广告用途分别确认账号、期限和费用。联系达人前核对音频能否用于计划的渠道，未获许可的内容保留原帖使用范围。',
            'Never condition samples, fees or bonuses on customer reviews. Agree on channels, term and fees separately for the original post, brand reposts, edits and ads. Check music rights and stay within the agreed scope.')
      ]
    };
  }

  function performance(c) {
    const t = language(c);
    return {
      title: t('决定补拍、续约还是停投', 'Decide whether to revise, renew or stop'),
      paragraphs: [
        t('发布后 24 小时检查链接和商品库存，摘录高频提问。第 3 天比较同等发布时长的商品点击与成交，第 7 天记录阶段判断，等归因及退货数据完整后再核算净收益。单条订单太少时保留观察，避免仅按播放量采购下一批。',
          'Check links, stock and shopper questions after 24 hours. Compare clicks and orders over equal windows on day three. Make a provisional call on day seven, then reconcile once attribution and returns settle. Allow more time for thin data.'),
        c.tt ? t('将定向邀请数、接受数、签收数、有效发布数按同一批次登记。按每条有效内容分摊该批全部寄样成本，包含未发帖的样品。达人订单与 GMV Max 可能重复，核对同一订单后只计一次销售额，分别扣除实际佣金和广告费。',
          'Track invitations, acceptances, deliveries and valid posts by cohort. Spread all sample costs, including unposted samples, over valid posts. Reconcile overlapping creator and GMV Max orders once for revenue and deduct actual commission and ads separately.')
          : t('按活动、原帖和跟踪链接核对同一批订单，剔除取消与退款。将可追踪净收入减去综合成本、实际报酬和授权等开支，再比较各个场景的回收。没有可用归因时将结果保留为内容表现。',
            'Reconcile orders across campaigns, posts and links, excluding cancellations and refunds. Subtract costs, compensation and licenses from attributable net revenue by angle. If attribution is unavailable, report content performance only.')
      ],
      headers: [t('信号', 'Signal'), t('先查', 'Check first'), t('下一步', 'Next action')],
      rows: [
        [t('接受少或交付慢', 'Low uptake or late posts'), t('逐个比较回复率、签收率和发布率。', 'Locate the drop between reply, delivery and post.'), t('回复少时在首段写清报酬。签收后进展慢则精简任务，先确认一个可拍动作。', 'Clarify the offer if replies lag. After delivery, agree on just one proof shot to unblock filming.')],
        [t('观看多、点击少', 'Views without clicks'), t('商品何时第一次出现，能否直接看到取物动作。', 'How early do shoppers see the product in use?'), t('把打开前袋或找出小瓶放在开头，保留价格、人物和结尾做对照。', 'Open on grabbing the item. Hold price, creator and ending steady.')],
        [t('点击多、成交少', 'Clicks without orders'), t('落地款式、到手价、配送时间和评论中的尺寸疑问。', 'Selected variant, delivered price, shipping time and questions about size.'), t('先修链接与详情信息。补一条真实物品对比，观察转化后再增发。', 'Fix the link and listing. Add a real size comparison and reassess conversion before commissioning more.')],
        [t('净收益达标', 'Target profit met'), t('扣除退款、佣金、寄样、稿费、授权与广告费后仍保留目标利润。', 'Target holds after returns, fees, commissions, samples, licensing and ads.'), t('原达人续拍一个相邻场景。若加投广告，单独记录启投前后的自然表现和费用。', 'Book one related use case with the same creator. Track organic performance and cost separately around any paid test.')]
      ]
    };
  }

  function affiliate(c) {
    const t = language(c);
    const period = quantity(c.period) && c.period > 0 ? t(c.period + ' 天', c.period + ' days') : '—';
    return {
      title: t('Creator Connections 活动安排', 'Creator Connections campaign setup'),
      paragraphs: [
        t('先核对广告账号和品牌资格，确认参与活动的黑色中号 ASIN、库存及详情页。活动向符合条件的创作者开放，按符合条件的销售计算奖励。单独约稿、寄样、固定交付日和素材授权均需另行协商。',
          'Check account and brand eligibility, then verify the medium black ASIN, stock and listing. This campaign offers eligible creators a bonus on qualifying sales. Arrange any commissioned work, samples, specific deadlines and usage rights separately.'),
        t('活动前半段检查领取、内容发布和链接表现。若创作者有兴趣但迟迟没有内容，先补充包内俯拍图和物品尺寸对照。后半段核对奖励预算消耗和退货，下轮保留带来可追踪净收益的场景。',
          'Review participation, posts and links midway through the campaign. If interested creators stall, add an overhead photo and a real size reference. Check bonus spend and returns before reusing an angle next cycle.')
      ],
      headers: [t('开始日', 'Start'), t('周期', 'Duration'), t('奖励佣金', 'Bonus'), t('佣金预算上限', 'Bonus budget cap')],
      rows: [[date(c.ccStart) ? t(c.ccStart, date(c.ccStart)) : '—', period, commission(c) ? c.rate + '%' : '—', valid(c.cap) ? amount(c, c.cap) : '—']]
    };
  }

  function plan(c) {
    const t = language(c);
    if (!c.tt && c.cc) return [affiliate(c), directions(c), review(c), performance(c)];
    const selected = [...new Set(c.selected || [])].filter(i => Number.isInteger(i) && !!angles[i]);
    return [
      directions(c), selection(c, selected), economics(c, selected), schedule(c), review(c), performance(c)
    ];
  }

  function detail(c,i) {
    const t=language(c),a=angles[i],r=c.people[i],messagesFor=messages(c,[i]);
    return {
      profile:r.profile??niches(c)[i],screen:t(...a.fit)+' · '+t(...a.demo),
      avoid:t('排除用剪辑遮住关键动作的作品，核对同类观众的真实提问、合作披露与交期。','Check genuine questions, disclosure and timing. Exclude cuts that conceal the action.'),
      invite:r.invite??invite(c,i),brief:r.brief??brief(c,i),
      ...Object.fromEntries(['noReply','confirm','dispatch','delivery','renew'].map((key,j)=>
        [key,r[key]??(messagesFor[j].text+'\n\n'+(j===0?'Would this angle fit your schedule? ':'Creative focus: ')+a.pitch)]))
    };
  }

  const ideas=()=>angles.map(a=>({
    topic:a.demo[0],shoot:a.demo[0],amazonShot:a.demo[0],tt:a.hook,am:a.hook,brief:a.demo[1]
  }));
  window.FC12PromotionCreators = Object.freeze({plan, invite, brief, niches, ideas, cc, detail});
})();
