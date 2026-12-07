'use strict';
// Curated 4-day Tokyo & Kyoto Investor Showcase Trip (verified public coordinates, synced days & spots, sample group expenses).
const SEED_TRIP = {
  id: 'trip-tokyo-kyoto-demo',
  name: 'Tokyo & Kyoto Showcase (4 Days)',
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
      items: [
        {
          id: 'i1-1',
          time: '09:30',
          title: 'Morning walk through Meiji Jingu Shrine',
          note: 'Enter via Harajuku South Torii gate before crowds peak; forested path leads straight to the main courtyard.',
          spotId: 'meiji_jingu'
        },
        {
          id: 'i1-2',
          time: '11:30',
          title: 'Cat Street boutiques & espresso break',
          note: 'Walk south from Omotesando through Cat Street toward Shibuya; browse Japanese select shops & vintage denim.',
          spotId: 'cat_street'
        },
        {
          id: 'i1-3',
          time: '14:00',
          title: 'Check-in & bag drop at Hotel Groove Shinjuku',
          note: 'Quick JR Yamanote hop to Shinjuku East Exit; refresh before golden hour.',
          spotId: 'shinjuku_hotel'
        },
        {
          id: 'i1-4',
          time: '17:00',
          title: 'Sunset rooftop panorama at Shibuya Sky',
          note: 'Timed entry 17:00 slot for Mount Fuji silhouette & Shibuya Crossing night glow.',
          spotId: 'shibuya_sky'
        },
        {
          id: 'i1-5',
          time: '19:30',
          title: 'Ramen dinner at Afuri Ebisu',
          note: 'Signature Yuzu Shio ramen & aburi chashu rice bowl.',
          spotId: 'afuri_ebisu'
        }
      ]
    },
    {
      id: 'd2',
      date: '2026-10-17',
      title: 'Asakusa, Tsukiji & teamLab Borderless',
      place: 'Tokyo · East & Minato',
      items: [
        {
          id: 'i2-1',
          time: '08:30',
          title: 'Senso-ji Temple & Nakamise-dori',
          note: 'Arrive early for clear photos at Kaminarimon Gate and freshly baked ningyo-yaki.',
          spotId: 'sensoji'
        },
        {
          id: 'i2-2',
          time: '11:00',
          title: 'Tsukiji Outer Market tasting loop',
          note: 'Tamagoyaki, matcha latte, wagyu skewers & seasonal fruit stalls.',
          spotId: 'tsukiji_market'
        },
        {
          id: 'i2-3',
          time: '14:00',
          title: 'Ginza Itoya flagship & Loft stationery',
          note: 'Twelve floors of Japanese pens, travel notebooks, and design goods.',
          spotId: 'ginza_itoya'
        },
        {
          id: 'i2-4',
          time: '17:00',
          title: 'teamLab Borderless at Azabudai Hills',
          note: 'Immersive digital art museum — wear flat shoes and allow ~2.5 hours.',
          spotId: 'teamlab_azabudai'
        }
      ]
    },
    {
      id: 'd3',
      date: '2026-10-18',
      title: 'Shinkansen to Kyoto · Higashiyama',
      place: 'Tokyo → Kyoto',
      items: [
        {
          id: 'i3-1',
          time: '08:30',
          title: 'Tokaido Shinkansen Nozomi · Tokyo → Kyoto',
          note: 'Reserve right-hand D/E seats for Mount Fuji views (~2h10m). Pick up ekiben at Tokyo Station.',
          spotId: 'tokyo_station'
        },
        {
          id: 'i3-2',
          time: '11:00',
          title: 'Arrive Kyoto Station & luggage delivery',
          note: 'Drop bags at station coin lockers or forward to Ace Hotel Kyoto in Karasuma Oike.',
          spotId: 'kyoto_station'
        },
        {
          id: 'i3-3',
          time: '13:30',
          title: 'Kiyomizu-dera & Sannenzaka historic lanes',
          note: 'Wooden stage overlooking Kyoto valley, then descend through Ninenzaka teahouses.',
          spotId: 'kiyomizu_dera'
        },
        {
          id: 'i3-4',
          time: '18:30',
          title: 'Gion Hanamikoji stroll & Pontocho dinner',
          note: 'Lantern-lit riverside izakaya dining along Kamogawa.',
          spotId: 'gion_hanamikoji'
        }
      ]
    },
    {
      id: 'd4',
      date: '2026-10-19',
      title: 'Fushimi Inari, Arashiyama & Nishiki',
      place: 'Kyoto',
      items: [
        {
          id: 'i4-1',
          time: '07:30',
          title: 'Fushimi Inari Taisha vermilion torii trail',
          note: 'Early start for peaceful hike to Yotsutsuji panoramic viewpoint.',
          spotId: 'fushimi_inari'
        },
        {
          id: 'i4-2',
          time: '11:00',
          title: 'Arashiyama Bamboo Grove & Togetsukyo',
          note: 'JR Sagano Line to Saga-Arashiyama; pair with Tenryu-ji Zen garden.',
          spotId: 'arashiyama_bamboo'
        },
        {
          id: 'i4-3',
          time: '13:00',
          title: 'Riverside pour-over at % Arabica Arashiyama',
          note: 'Kyoto Latte overlooking Katsura River.',
          spotId: 'arabica_arashiyama'
        },
        {
          id: 'i4-4',
          time: '16:30',
          title: 'Nishiki Market snacks & farewell dinner',
          note: 'Kyoto pickles, roasted chestnuts, yuba, and local craft sake.',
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
      days: ['d4']
    }
  ],
  expenses: [
    {
      id: 'exp-1',
      name: 'Hotel Groove Shinjuku (2 nights)',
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
