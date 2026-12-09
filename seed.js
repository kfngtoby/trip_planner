'use strict';
// Curated 4-day Tokyo & Kyoto Investor Showcase Trip (verified public coordinates, synced days & spots, sample group expenses).
const SEED_TRIP = {
  id: 'trip-tokyo-kyoto-demo',
  name: 'Tokyo & Kyoto Showcase (4 Days)',
  zh: {
    name: '東京・京都精選示範（4 日遊）',
    _name: 'Tokyo & Kyoto Showcase (4 Days)'
  },
  currency: 'JPY',
  members: [
    { id: 'm-alex', name: 'Alex' },
    { id: 'm-maya', name: 'Maya' },
    { id: 'm-kenji', name: 'Kenji' }
  ],
  days: [
    {
      id: 'd1',
      date: '2026-10-16',
      title: 'Shibuya, Meiji Jingu & Harajuku',
      place: 'Tokyo · Shibuya & Harajuku',
      zh: {
        title: '澀谷、明治神宮與原宿',
        _title: 'Shibuya, Meiji Jingu & Harajuku',
        place: '東京 · 澀谷＆原宿',
        _place: 'Tokyo · Shibuya & Harajuku'
      },
      items: [
        {
          id: 'i1-1',
          time: '09:30',
          title: 'Morning walk through Meiji Jingu Shrine',
          note: 'Enter via Harajuku South Torii gate before crowds peak; forested path leads straight to the main courtyard.',
          zh: {
            title: '晨間漫步明治神宮參道',
            _title: 'Morning walk through Meiji Jingu Shrine',
            note: '趁人潮湧現前從原宿南參道鳥居入內，林蔭步道直通本殿中庭。',
            _note: 'Enter via Harajuku South Torii gate before crowds peak; forested path leads straight to the main courtyard.'
          },
          spotId: 'meiji_jingu'
        },
        {
          id: 'i1-2',
          time: '11:30',
          title: 'Cat Street boutiques & espresso break',
          note: 'Walk south from Omotesando through Cat Street toward Shibuya; browse Japanese select shops & vintage denim.',
          zh: {
            title: 'Cat Street 選物店與精品咖啡小憩',
            _title: 'Cat Street boutiques & espresso break',
            note: '從表參道沿 Cat Street 步行前往澀谷，逛日系選物店與古著丹寧。',
            _note: 'Walk south from Omotesando through Cat Street toward Shibuya; browse Japanese select shops & vintage denim.'
          },
          spotId: 'cat_street'
        },
        {
          id: 'i1-3',
          time: '14:00',
          title: 'Check-in & bag drop at Hotel Groove Shinjuku',
          note: 'Quick JR Yamanote hop to Shinjuku East Exit; refresh before golden hour.',
          zh: {
            title: 'Hotel Groove Shinjuku 辦理入住及寄存行李',
            _title: 'Check-in & bag drop at Hotel Groove Shinjuku',
            note: '搭 JR 山手線前往新宿東口寄存行李，稍作整頓迎接日落時分。',
            _note: 'Quick JR Yamanote hop to Shinjuku East Exit; refresh before golden hour.'
          },
          spotId: 'shinjuku_hotel'
        },
        {
          id: 'i1-4',
          time: '17:00',
          title: 'Sunset rooftop panorama at Shibuya Sky',
          note: 'Timed entry 17:00 slot for Mount Fuji silhouette & Shibuya Crossing night glow.',
          zh: {
            title: 'Shibuya Sky 高空展望台日落全景',
            _title: 'Sunset rooftop panorama at Shibuya Sky',
            note: '預約 17:00 入場時段，俯瞰富士山剪影與澀谷十字路口夜景。',
            _note: 'Timed entry 17:00 slot for Mount Fuji silhouette & Shibuya Crossing night glow.'
          },
          spotId: 'shibuya_sky'
        },
        {
          id: 'i1-5',
          time: '19:30',
          title: 'Ramen dinner at Afuri Ebisu',
          note: 'Signature Yuzu Shio ramen & aburi chashu rice bowl.',
          zh: {
            title: '阿夫利 AFURI 惠比壽柚子鹽拉麵晚餐',
            _title: 'Ramen dinner at Afuri Ebisu',
            note: '招牌柚子鹽拉麵配炙燒叉燒飯。',
            _note: 'Signature Yuzu Shio ramen & aburi chashu rice bowl.'
          },
          spotId: 'afuri_ebisu'
        }
      ]
    },
    {
      id: 'd2',
      date: '2026-10-17',
      title: 'Asakusa, Tsukiji & teamLab Borderless',
      place: 'Tokyo · East & Minato',
      zh: {
        title: '淺草、築地與 teamLab 無界',
        _title: 'Asakusa, Tsukiji & teamLab Borderless',
        place: '東京 · 東區＆港區',
        _place: 'Tokyo · East & Minato'
      },
      items: [
        {
          id: 'i2-1',
          time: '08:30',
          title: 'Senso-ji Temple & Nakamise-dori',
          note: 'Arrive early for clear photos at Kaminarimon Gate and freshly baked ningyo-yaki.',
          zh: {
            title: '淺草寺與仲見世通商店街',
            _title: 'Senso-ji Temple & Nakamise-dori',
            note: '清晨抵達拍下人少的雷門大燈籠，品嚐現烤人形燒。',
            _note: 'Arrive early for clear photos at Kaminarimon Gate and freshly baked ningyo-yaki.'
          },
          spotId: 'sensoji'
        },
        {
          id: 'i2-2',
          time: '11:00',
          title: 'Tsukiji Outer Market tasting loop',
          note: 'Tamagoyaki, matcha latte, wagyu skewers & seasonal fruit stalls.',
          zh: {
            title: '築地場外市場邊走邊吃巡禮',
            _title: 'Tsukiji Outer Market tasting loop',
            note: '玉子燒、宇治抹茶拿鐵、和牛串與當季鮮果攤位。',
            _note: 'Tamagoyaki, matcha latte, wagyu skewers & seasonal fruit stalls.'
          },
          spotId: 'tsukiji_market'
        },
        {
          id: 'i2-3',
          time: '14:00',
          title: 'Ginza Itoya flagship & Loft stationery',
          note: 'Twelve floors of Japanese pens, travel notebooks, and design goods.',
          zh: {
            title: '銀座伊東屋旗艦店與文具巡禮',
            _title: 'Ginza Itoya flagship & Loft stationery',
            note: '十二層日系鋼筆、旅遊手帳與設計文具一次逛足。',
            _note: 'Twelve floors of Japanese pens, travel notebooks, and design goods.'
          },
          spotId: 'ginza_itoya'
        },
        {
          id: 'i2-4',
          time: '17:00',
          title: 'teamLab Borderless at Azabudai Hills',
          note: 'Immersive digital art museum — wear flat shoes and allow ~2.5 hours.',
          zh: {
            title: '麻布台之丘 teamLab 無界美術館',
            _title: 'teamLab Borderless at Azabudai Hills',
            note: '沉浸式數碼藝術美術館，建議穿著平底鞋並預留約 2.5 小時。',
            _note: 'Immersive digital art museum — wear flat shoes and allow ~2.5 hours.'
          },
          spotId: 'teamlab_azabudai'
        }
      ]
    },
    {
      id: 'd3',
      date: '2026-10-18',
      title: 'Shinkansen to Kyoto · Higashiyama',
      place: 'Tokyo → Kyoto',
      zh: {
        title: '新幹線前往京都 · 東山漫步',
        _title: 'Shinkansen to Kyoto · Higashiyama',
        place: '東京 → 京都',
        _place: 'Tokyo → Kyoto'
      },
      items: [
        {
          id: 'i3-1',
          time: '08:30',
          title: 'Tokaido Shinkansen Nozomi · Tokyo → Kyoto',
          note: 'Reserve right-hand D/E seats for Mount Fuji views (~2h10m). Pick up ekiben at Tokyo Station.',
          zh: {
            title: '東海道新幹線希望號・東京 → 京都',
            _title: 'Tokaido Shinkansen Nozomi · Tokyo → Kyoto',
            note: '預訂右側 D/E 靠窗席欣賞富士山（約 2 小時 10 分），並於東京站購買鐵路便當。',
            _note: 'Reserve right-hand D/E seats for Mount Fuji views (~2h10m). Pick up ekiben at Tokyo Station.'
          },
          spotId: 'tokyo_station'
        },
        {
          id: 'i3-2',
          time: '11:00',
          title: 'Arrive Kyoto Station & luggage delivery',
          note: 'Drop bags at station coin lockers or forward to Ace Hotel Kyoto in Karasuma Oike.',
          zh: {
            title: '抵達京都站與當日行李寄送',
            _title: 'Arrive Kyoto Station & luggage delivery',
            note: '行李可先寄存車站儲物櫃或配送至烏丸御池的京都艾斯酒店。',
            _note: 'Drop bags at station coin lockers or forward to Ace Hotel Kyoto in Karasuma Oike.'
          },
          spotId: 'kyoto_station'
        },
        {
          id: 'i3-3',
          time: '13:30',
          title: 'Kiyomizu-dera & Sannenzaka historic lanes',
          note: 'Wooden stage overlooking Kyoto valley, then descend through Ninenzaka teahouses.',
          zh: {
            title: '清水寺與三年坂・二年坂古街',
            _title: 'Kiyomizu-dera & Sannenzaka historic lanes',
            note: '登上懸空清水舞台眺望京都市景，再沿二年坂茶屋老街漫步而下。',
            _note: 'Wooden stage overlooking Kyoto valley, then descend through Ninenzaka teahouses.'
          },
          spotId: 'kiyomizu_dera'
        },
        {
          id: 'i3-4',
          time: '18:30',
          title: 'Gion Hanamikoji stroll & Pontocho dinner',
          note: 'Lantern-lit riverside izakaya dining along Kamogawa.',
          zh: {
            title: '祇園花見小路漫步與先斗町晚餐',
            _title: 'Gion Hanamikoji stroll & Pontocho dinner',
            note: '走進燈籠映照的町家花巷，於鴨川畔先斗町居酒屋享用晚餐。',
            _note: 'Lantern-lit riverside izakaya dining along Kamogawa.'
          },
          spotId: 'gion_hanamikoji'
        }
      ]
    },
    {
      id: 'd4',
      date: '2026-10-19',
      title: 'Fushimi Inari, Arashiyama & Nishiki',
      place: 'Kyoto',
      zh: {
        title: '伏見稻荷、嵐山與錦市場',
        _title: 'Fushimi Inari, Arashiyama & Nishiki',
        place: '京都',
        _place: 'Kyoto'
      },
      items: [
        {
          id: 'i4-1',
          time: '07:30',
          title: 'Fushimi Inari Taisha vermilion torii trail',
          note: 'Early start for peaceful hike to Yotsutsuji panoramic viewpoint.',
          zh: {
            title: '伏見稻荷大社千本鳥居登山道',
            _title: 'Fushimi Inari Taisha vermilion torii trail',
            note: '清晨出發避開人潮，悠閒健行至四辻展望台俯瞰京都市景。',
            _note: 'Early start for peaceful hike to Yotsutsuji panoramic viewpoint.'
          },
          spotId: 'fushimi_inari'
        },
        {
          id: 'i4-2',
          time: '11:00',
          title: 'Arashiyama Bamboo Grove & Togetsukyo',
          note: 'JR Sagano Line to Saga-Arashiyama; pair with Tenryu-ji Zen garden.',
          zh: {
            title: '嵐山竹林小徑與渡月橋',
            _title: 'Arashiyama Bamboo Grove & Togetsukyo',
            note: '搭乘 JR 嵯峨野線至嵯峨嵐山站，順遊天龍寺曹源池庭園。',
            _note: 'JR Sagano Line to Saga-Arashiyama; pair with Tenryu-ji Zen garden.'
          },
          spotId: 'arashiyama_bamboo'
        },
        {
          id: 'i4-3',
          time: '13:00',
          title: 'Riverside pour-over at % Arabica Arashiyama',
          note: 'Kyoto Latte overlooking Katsura River.',
          zh: {
            title: '% Arabica 京都嵐山店河畔手沖',
            _title: 'Riverside pour-over at % Arabica Arashiyama',
            note: '手握京都拿鐵在桂川渡月橋畔欣賞河岸風光。',
            _note: 'Kyoto Latte overlooking Katsura River.'
          },
          spotId: 'arabica_arashiyama'
        },
        {
          id: 'i4-4',
          time: '16:30',
          title: 'Nishiki Market snacks & farewell dinner',
          note: 'Kyoto pickles, roasted chestnuts, yuba, and local craft sake.',
          zh: {
            title: '錦市場街頭美食與惜別晚餐',
            _title: 'Nishiki Market snacks & farewell dinner',
            note: '京都漬物、丹波烤栗、現做湯葉與在地精釀清酒。',
            _note: 'Kyoto pickles, roasted chestnuts, yuba, and local craft sake.'
          },
          spotId: 'nishiki_market'
        }
      ]
    }
  ],
  spots: [
    {
      id: 'meiji_jingu',
      name: 'Meiji Jingu Shrine',
      jp: '明治神宮',
      city: 'Tokyo',
      cat: 'sights',
      lat: 35.6764,
      lon: 139.6993,
      hours: 'Sunrise–Sunset',
      link: 'https://www.meijijingu.or.jp/en/',
      gmaps: 'https://www.google.com/maps/search/?api=1&query=Meiji+Jingu+Shrine+Tokyo',
      note: 'Serene forested Shinto shrine in Shibuya dedicated to Emperor Meiji.',
      zh: {
        name: '明治神宮',
        _name: 'Meiji Jingu Shrine',
        city: '東京',
        _city: 'Tokyo',
        hours: '日出至日落',
        _hours: 'Sunrise–Sunset',
        note: '位於澀谷繁茂林間、奉祀明治天皇的莊嚴神社。',
        _note: 'Serene forested Shinto shrine in Shibuya dedicated to Emperor Meiji.'
      },
      days: ['d1']
    },
    {
      id: 'cat_street',
      name: 'Harajuku Cat Street',
      jp: 'キャットストリート',
      city: 'Tokyo',
      cat: 'fashion',
      lat: 35.6673,
      lon: 139.7064,
      hours: '11:00–20:00',
      link: '',
      gmaps: 'https://www.google.com/maps/search/?api=1&query=Cat+Street+Harajuku+Tokyo',
      note: 'Pedestrian-only boutique promenade linking Harajuku and Shibuya.',
      zh: {
        name: '原宿 Cat Street 貓街',
        _name: 'Harajuku Cat Street',
        city: '東京',
        _city: 'Tokyo',
        hours: '11:00–20:00',
        _hours: '11:00–20:00',
        note: '連結原宿與澀谷的人氣行人專屬選物精品街道。',
        _note: 'Pedestrian-only boutique promenade linking Harajuku and Shibuya.'
      },
      days: ['d1']
    },
    {
      id: 'shinjuku_hotel',
      name: 'Hotel Groove Shinjuku',
      jp: 'HOTEL GROOVE SHINJUKU',
      city: 'Tokyo',
      cat: 'base',
      lat: 35.6956,
      lon: 139.7006,
      hours: 'Check-in 15:00 · Check-out 11:00',
      link: '',
      gmaps: 'https://www.google.com/maps/search/?api=1&query=Hotel+Groove+Shinjuku+Tokyo',
      note: 'Central Shinjuku base with skyline views and direct airport limousine access.',
      zh: {
        name: '新宿 Hotel Groove 酒店',
        _name: 'Hotel Groove Shinjuku',
        city: '東京',
        _city: 'Tokyo',
        hours: '入住 15:00 · 退房 11:00',
        _hours: 'Check-in 15:00 · Check-out 11:00',
        note: '新宿核心高空景觀酒店，往返機場巴士便利。',
        _note: 'Central Shinjuku base with skyline views and direct airport limousine access.'
      },
      days: ['d1']
    },
    {
      id: 'shibuya_sky',
      name: 'Shibuya Sky Observatory',
      jp: '渋谷スカイ',
      city: 'Tokyo',
      cat: 'sights',
      lat: 35.6584,
      lon: 139.7022,
      hours: '10:00–22:30',
      link: 'https://www.shibuya-scramble-square.com/sky/',
      gmaps: 'https://www.google.com/maps/search/?api=1&query=SHIBUYA+SKY+Tokyo',
      note: '360° open-air observation deck 229m above Shibuya Crossing.',
      zh: {
        name: 'SHIBUYA SKY 展望台',
        _name: 'Shibuya Sky Observatory',
        city: '東京',
        _city: 'Tokyo',
        hours: '10:00–22:30',
        _hours: '10:00–22:30',
        note: '位於澀谷站上方 229 公尺的 360 度露天高空展望台。',
        _note: '360° open-air observation deck 229m above Shibuya Crossing.'
      },
      days: ['d1']
    },
    {
      id: 'afuri_ebisu',
      name: 'AFURI Ramen Ebisu',
      jp: 'AFURI 恵比寿',
      city: 'Tokyo',
      cat: 'food',
      lat: 35.6476,
      lon: 139.7106,
      hours: '11:00–23:00',
      link: 'https://afuri.com/',
      gmaps: 'https://www.google.com/maps/search/?api=1&query=AFURI+Ebisu+Tokyo',
      note: 'Acclaimed Yuzu Shio ramen with charcoal-grilled chashu.',
      zh: {
        name: 'AFURI 柚子鹽拉麵 惠比壽店',
        _name: 'AFURI Ramen Ebisu',
        city: '東京',
        _city: 'Tokyo',
        hours: '11:00–23:00',
        _hours: '11:00–23:00',
        note: '以清爽柚子鹽高湯與炭火現烤叉燒聞名的人氣拉麵。',
        _note: 'Acclaimed Yuzu Shio ramen with charcoal-grilled chashu.'
      },
      days: ['d1']
    },
    {
      id: 'sensoji',
      name: 'Senso-ji Temple',
      jp: '浅草寺',
      city: 'Tokyo',
      cat: 'sights',
      lat: 35.7148,
      lon: 139.7967,
      hours: '06:00–17:00 (grounds 24h)',
      link: 'https://www.senso-ji.jp/english/',
      gmaps: 'https://www.google.com/maps/search/?api=1&query=Senso-ji+Temple+Asakusa+Tokyo',
      note: 'Tokyo’s oldest Buddhist temple with iconic Kaminarimon lantern gate.',
      zh: {
        name: '淺草寺',
        _name: 'Senso-ji Temple',
        city: '東京',
        _city: 'Tokyo',
        hours: '06:00–17:00（境內 24 小時開放）',
        _hours: '06:00–17:00 (grounds 24h)',
        note: '東京最古老的佛教寺院，以標誌性的雷門大燈籠聞名。',
        _note: 'Tokyo’s oldest Buddhist temple with iconic Kaminarimon lantern gate.'
      },
      days: ['d2']
    },
    {
      id: 'tsukiji_market',
      name: 'Tsukiji Outer Market',
      jp: '築地場外市場',
      city: 'Tokyo',
      cat: 'food',
      lat: 35.6655,
      lon: 139.7707,
      hours: '07:00–14:00',
      link: 'https://www.tsukiji.or.jp/english/',
      gmaps: 'https://www.google.com/maps/search/?api=1&query=Tsukiji+Outer+Market+Tokyo',
      note: 'Lively culinary market famous for street bites, knives, and matcha.',
      zh: {
        name: '築地場外市場',
        _name: 'Tsukiji Outer Market',
        city: '東京',
        _city: 'Tokyo',
        hours: '07:00–14:00',
        _hours: '07:00–14:00',
        note: '充滿活力的東京美食市場，集結現做海鮮小吃、料理刀具與抹茶。',
        _note: 'Lively culinary market famous for street bites, knives, and matcha.'
      },
      days: ['d2']
    },
    {
      id: 'ginza_itoya',
      name: 'Ginza Itoya Flagship',
      jp: '銀座 伊東屋',
      city: 'Tokyo',
      cat: 'shopping',
      lat: 35.6736,
      lon: 139.7671,
      hours: '10:00–20:00',
      link: 'https://www.ito-ya.co.jp/',
      gmaps: 'https://www.google.com/maps/search/?api=1&query=Ginza+Itoya+Tokyo',
      note: 'Iconic 12-story stationery & design landmark on Chuo-dori.',
      zh: {
        name: '銀座伊東屋旗艦店',
        _name: 'Ginza Itoya Flagship',
        city: '東京',
        _city: 'Tokyo',
        hours: '10:00–20:00',
        _hours: '10:00–20:00',
        note: '銀座中央通上樓高 12 層的經典日本文具與設計地標。',
        _note: 'Iconic 12-story stationery & design landmark on Chuo-dori.'
      },
      days: ['d2']
    },
    {
      id: 'teamlab_azabudai',
      name: 'teamLab Borderless Azabudai Hills',
      jp: 'チームラボボーダレス 麻布台ヒルズ',
      city: 'Tokyo',
      cat: 'activity',
      lat: 35.6606,
      lon: 139.7405,
      hours: '09:00–21:00',
      link: 'https://www.teamlab.art/e/tokyo/',
      gmaps: 'https://www.google.com/maps/search/?api=1&query=teamLab+Borderless+Azabudai+Hills',
      note: 'Boundary-free interactive digital art museum in Azabudai Hills Garden Plaza B.',
      zh: {
        name: 'teamLab Borderless 麻布台之丘',
        _name: 'teamLab Borderless Azabudai Hills',
        city: '東京',
        _city: 'Tokyo',
        hours: '09:00–21:00',
        _hours: '09:00–21:00',
        note: '位於麻布台之丘 Garden Plaza B 的無界互動數碼藝術美術館。',
        _note: 'Boundary-free interactive digital art museum in Azabudai Hills Garden Plaza B.'
      },
      days: ['d2']
    },
    {
      id: 'tokyo_station',
      name: 'Tokyo Station (Shinkansen)',
      jp: '東京駅',
      city: 'Tokyo',
      cat: 'train',
      lat: 35.6812,
      lon: 139.7671,
      hours: '05:30–23:30',
      link: '',
      gmaps: 'https://www.google.com/maps/search/?api=1&query=Tokyo+Station',
      note: 'Tokaido Shinkansen departure hub & Ekibenya Matsuri bento hall.',
      zh: {
        name: '東京站（東海道新幹線）',
        _name: 'Tokyo Station (Shinkansen)',
        city: '東京',
        _city: 'Tokyo',
        hours: '05:30–23:30',
        _hours: '05:30–23:30',
        note: '東海道新幹線起點站與匯集各地名產便當的「駅弁屋 祭」。',
        _note: 'Tokaido Shinkansen departure hub & Ekibenya Matsuri bento hall.'
      },
      days: ['d3']
    },
    {
      id: 'kyoto_station',
      name: 'JR Kyoto Station',
      jp: '京都駅',
      city: 'Kyoto',
      cat: 'train',
      lat: 34.9858,
      lon: 135.7588,
      hours: '05:30–23:30',
      link: '',
      gmaps: 'https://www.google.com/maps/search/?api=1&query=Kyoto+Station',
      note: 'Architectural steel-and-glass rail gateway to Kyoto.',
      zh: {
        name: 'JR 京都站',
        _name: 'JR Kyoto Station',
        city: '京都',
        _city: 'Kyoto',
        hours: '05:30–23:30',
        _hours: '05:30–23:30',
        note: '鋼骨玻璃現代建築與百年古都交會的京都交通玄關。',
        _note: 'Architectural steel-and-glass rail gateway to Kyoto.'
      },
      days: ['d3']
    },
    {
      id: 'kiyomizu_dera',
      name: 'Kiyomizu-dera Temple',
      jp: '清水寺',
      city: 'Kyoto',
      cat: 'sights',
      lat: 34.9949,
      lon: 135.7850,
      hours: '06:00–18:00',
      link: 'https://www.kiyomizudera.or.jp/en/',
      gmaps: 'https://www.google.com/maps/search/?api=1&query=Kiyomizu-dera+Kyoto',
      note: 'UNESCO World Heritage hillside temple with panoramic wooden veranda.',
      zh: {
        name: '清水寺',
        _name: 'Kiyomizu-dera Temple',
        city: '京都',
        _city: 'Kyoto',
        hours: '06:00–18:00',
        _hours: '06:00–18:00',
        note: '名列世界文化遺產的東山古剎，以懸空木造舞台景觀聞名。',
        _note: 'UNESCO World Heritage hillside temple with panoramic wooden veranda.'
      },
      days: ['d3']
    },
    {
      id: 'gion_hanamikoji',
      name: 'Gion Hanamikoji & Pontocho',
      jp: '祇園 花見小路・先斗町',
      city: 'Kyoto',
      cat: 'food',
      lat: 35.0037,
      lon: 135.7751,
      hours: 'Evening dining 17:30–23:00',
      link: '',
      gmaps: 'https://www.google.com/maps/search/?api=1&query=Hanamikoji+Street+Gion+Kyoto',
      note: 'Preserved machiya teahouse district and atmospheric Kamogawa dining alley.',
      zh: {
        name: '祇園花見小路與先斗町',
        _name: 'Gion Hanamikoji & Pontocho',
        city: '京都',
        _city: 'Kyoto',
        hours: '晚間餐飲 17:30–23:00',
        _hours: 'Evening dining 17:30–23:00',
        note: '保存完整的京町家茶屋街與鴨川畔充滿氛圍的美食小巷。',
        _note: 'Preserved machiya teahouse district and atmospheric Kamogawa dining alley.'
      },
      days: ['d3']
    },
    {
      id: 'fushimi_inari',
      name: 'Fushimi Inari Taisha',
      jp: '伏見稲荷大社',
      city: 'Kyoto',
      cat: 'sights',
      lat: 34.9671,
      lon: 135.7727,
      hours: 'Open 24h',
      link: 'https://inari.jp/en/',
      gmaps: 'https://www.google.com/maps/search/?api=1&query=Fushimi+Inari+Taisha+Kyoto',
      note: 'Thousands of vermilion Senbon Torii gates winding up Mount Inari.',
      zh: {
        name: '伏見稻荷大社',
        _name: 'Fushimi Inari Taisha',
        city: '京都',
        _city: 'Kyoto',
        hours: '24 小時開放',
        _hours: 'Open 24h',
        note: '綿延上千座朱紅色「千本鳥居」一路蜿蜒至稻荷山頂。',
        _note: 'Thousands of vermilion Senbon Torii gates winding up Mount Inari.'
      },
      days: ['d4']
    },
    {
      id: 'arashiyama_bamboo',
      name: 'Arashiyama Bamboo Grove',
      jp: '嵐山 竹林の小径',
      city: 'Kyoto',
      cat: 'sights',
      lat: 35.0168,
      lon: 135.6713,
      hours: 'Open 24h',
      link: '',
      gmaps: 'https://www.google.com/maps/search/?api=1&query=Arashiyama+Bamboo+Grove+Kyoto',
      note: 'Towering emerald bamboo walkway beside Tenryu-ji north gate.',
      zh: {
        name: '嵐山竹林小徑',
        _name: 'Arashiyama Bamboo Grove',
        city: '京都',
        _city: 'Kyoto',
        hours: '24 小時開放',
        _hours: 'Open 24h',
        note: '緊鄰天龍寺北門、高聳入雲的翠綠竹林散策步道。',
        _note: 'Towering emerald bamboo walkway beside Tenryu-ji north gate.'
      },
      days: ['d4']
    },
    {
      id: 'arabica_arashiyama',
      name: '% Arabica Kyoto Arashiyama',
      jp: '% ARABICA 京都嵐山',
      city: 'Kyoto',
      cat: 'food',
      lat: 35.0138,
      lon: 135.6760,
      hours: '09:00–18:00',
      link: 'https://arabica.coffee/',
      gmaps: 'https://www.google.com/maps/search/?api=1&query=Arabica+Kyoto+Arashiyama',
      note: 'Minimalist riverside coffee roaster by Togetsukyo Bridge.',
      zh: {
        name: '% Arabica 京都嵐山店',
        _name: '% Arabica Kyoto Arashiyama',
        city: '京都',
        _city: 'Kyoto',
        hours: '09:00–18:00',
        _hours: '09:00–18:00',
        note: '坐落於渡月橋畔、風格極簡的桂川河岸咖啡烘豆名店。',
        _note: 'Minimalist riverside coffee roaster by Togetsukyo Bridge.'
      },
      days: ['d4']
    },
    {
      id: 'nishiki_market',
      name: 'Nishiki Market',
      jp: '錦市場',
      city: 'Kyoto',
      cat: 'food',
      lat: 35.0050,
      lon: 135.7649,
      hours: '09:30–18:00',
      link: 'https://www.kyoto-nishiki.or.jp/',
      gmaps: 'https://www.google.com/maps/search/?api=1&query=Nishiki+Market+Kyoto',
      note: 'Five-block covered culinary arcade known as Kyoto’s Kitchen.',
      zh: {
        name: '錦市場',
        _name: 'Nishiki Market',
        city: '京都',
        _city: 'Kyoto',
        hours: '09:30–18:00',
        _hours: '09:30–18:00',
        note: '綿延五個街區、被譽為「京都廚房」的有頂蓋傳統美食長廊。',
        _note: 'Five-block covered culinary arcade known as Kyoto’s Kitchen.'
      },
      days: ['d4']
    }
  ],
  expenses: [
    {
      id: 'exp-1',
      name: 'Hotel Groove Shinjuku (2 nights)',
      zh: { name: '新宿 Hotel Groove 酒店（2 晚）', _name: 'Hotel Groove Shinjuku (2 nights)' },
      amount: 6600000,
      category: 'Accommodation',
      dayId: 'd1',
      paid: { 'm-alex': 6600000 },
      owed: { 'm-alex': 2200000, 'm-maya': 2200000, 'm-kenji': 2200000 },
      mode: 'equal',
      created: 1760580000000
    },
    {
      id: 'exp-2',
      name: 'Shibuya Sky Sunset Tickets (×3)',
      zh: { name: 'Shibuya Sky 日落門票（×3）', _name: 'Shibuya Sky Sunset Tickets (×3)' },
      amount: 750000,
      category: 'Attractions',
      dayId: 'd1',
      paid: { 'm-maya': 750000 },
      owed: { 'm-alex': 250000, 'm-maya': 250000, 'm-kenji': 250000 },
      mode: 'equal',
      created: 1760605000000
    },
    {
      id: 'exp-3',
      name: 'teamLab Borderless Tickets (×3)',
      zh: { name: 'teamLab 無界美術館門票（×3）', _name: 'teamLab Borderless Tickets (×3)' },
      amount: 1260000,
      category: 'Attractions',
      dayId: 'd2',
      paid: { 'm-kenji': 1260000 },
      owed: { 'm-alex': 420000, 'm-maya': 420000, 'm-kenji': 420000 },
      mode: 'equal',
      created: 1760690000000
    },
    {
      id: 'exp-4',
      name: 'Shinkansen Nozomi Tokyo → Kyoto (×3)',
      zh: { name: '新幹線希望號 東京 → 京都（×3）', _name: 'Shinkansen Nozomi Tokyo → Kyoto (×3)' },
      amount: 4251000,
      category: 'Transport',
      dayId: 'd3',
      paid: { 'm-maya': 4251000 },
      owed: { 'm-alex': 1417000, 'm-maya': 1417000, 'm-kenji': 1417000 },
      mode: 'equal',
      created: 1760745000000
    },
    {
      id: 'exp-5',
      name: 'Pontocho Riverside Izakaya Dinner',
      zh: { name: '先斗町鴨川畔居酒屋晚餐', _name: 'Pontocho Riverside Izakaya Dinner' },
      amount: 1890000,
      category: 'Food',
      dayId: 'd3',
      paid: { 'm-kenji': 1890000 },
      owed: { 'm-alex': 630000, 'm-maya': 630000, 'm-kenji': 630000 },
      mode: 'equal',
      created: 1760785000000
    }
  ],
  settlements: []
};
