'use strict';
let language=(()=>{
  try{
    const saved=localStorage.getItem('trip-lang');
    if(saved==='zh'||saved==='en')return saved;
  }catch{}
  try{
    const langs=Array.isArray(navigator?.languages)&&navigator.languages.length?navigator.languages:[navigator?.language||''];
    if(langs.some(l=>/^zh\b/i.test(String(l||''))))return 'zh';
  }catch{}
  return 'en';
})();
const ZH={
  'Details':'詳情','Categories':'分類','Close place':'關閉地點',
  'Setouchi':'瀨戶內','Map':'地圖','Itinerary':'行程','Shop':'購物','Expenses':'開支','Places':'地點','Add spot':'新增地點','Search':'搜尋','Search spots':'搜尋地點','This day':'當天','Fit map':'顯示全部','Drop a pin':'放置圖釘','Cancel pin drop':'取消圖釘','Current day':'日期','Language':'語言','Trip views':'旅程分頁','Map categories':'地圖分類','Interactive trip map':'互動旅程地圖','Places list':'地點清單','Zoom in':'放大','Zoom out':'縮小','Toggle attribution':'顯示地圖版權','Close popup':'關閉地點',
  'Slowpoke':'呆呆獸','Fashion & cosmetics':'時裝・美妝','Restaurants':'餐廳','Pokémon & cards':'寶可夢・卡牌','Photos & Christmas':'攝影・聖誕','Hotels & transport':'住宿・交通',
  'Google Maps':'Google 地圖','Directions':'路線','Research source':'資料連結','View on map':'查看地圖','Remove my spot':'移除地點','Research suggestion':'備選地點','Added by you':'自行新增','No places match. Clear search or filters.':'沒有符合的地點',
  'Export':'匯出','Export Google My Maps KML':'匯出 KML','Export places CSV':'匯出 CSV','Download backup':'下載備份','Import backup':'匯入備份','Connected':'已連線','Database unavailable · Saving disabled':'未能連線・暫停儲存',
  'Members':'成員','Add expense':'新增開支','Split expense':'分攤開支','Save item':'儲存','Save':'儲存','Close':'關閉','Amount · HKD':'金額・港元','Title':'項目','Paid by':'付款人','Multiple':'多人付款','Split between':'分攤成員','Equal':'均分','Exact':'自訂','Paid amount':'付款金額','Share amount':'分攤金額','Unassigned':'未分攤','Settlement':'結算','Transfers':'轉帳','All settled':'已結清','Balances and settlement':'餘額與結算','Remove expense':'移除開支','No expenses':'尚無開支','Expenses unavailable':'未能載入開支','You':'你','Partner':'伴侶','Member name':'成員名稱','New member':'新成員','Add member':'新增成員',
  'Accommodation':'住宿','Flights':'機票','Transport':'交通','Food':'餐飲','Shopping':'購物','Attractions':'景點','Other':'其他','Category':'分類','Trip day':'日期','Add a spot':'新增地點','Place name':'地點名稱','City':'城市','Latitude':'緯度','Longitude':'經度','Notes':'備註','Add actual expense':'新增開支','Item name':'項目名稱','Actual amount · HKD':'金額・港元','Payment / receipt note':'付款備註',
  'Enter a positive actual HKD amount.':'請輸入有效港元金額','Select at least one member.':'請至少選擇一位成員','Member amounts must match the expense total.':'成員金額總和須等於開支金額','Enter a member name (1–40 characters).':'請輸入成員名稱（1–40 字）','Enter an amount with up to two decimals.':'金額最多兩位小數','Invalid member amounts.':'成員金額無效','Maximum 30 members.':'最多 30 位成員','A name is required.':'請輸入名稱','Select a trip day.':'請選擇日期','Enter valid latitude and longitude.':'請輸入有效經緯度','Invalid category.':'分類無效','Could not save.':'未能儲存','Item removed.':'已移除','Saved to the trip database.':'已儲存','Connection unavailable. Please retry before adding an item.':'未能連線，請稍後再試','Tap the map where you want to add a spot.':'點按地圖新增地點','Some map tiles are unavailable. The places list and Google Maps links still work.':'部分地圖未能載入，仍可使用地點清單及 Google 地圖','Map unavailable. Use the places list and Google Maps directions.':'未能載入地圖，可使用地點清單及 Google 路線',
  'Saved data is unavailable; backup not created.':'未能載入資料，無法備份','Backup file is too large.':'備份檔案過大','Not a trip backup.':'並非旅程備份','Backup exceeds 500 items.':'備份超過 500 個項目','Backup imported. Existing IDs were not duplicated.':'已匯入備份，沒有重複項目',
  'Himeji':'姬路','Kobe':'神戶','Tottori':'鳥取','Okayama':'岡山','Takamatsu':'高松','Haneda':'羽田','KIX':'關西機場','Hong Kong':'香港','Tokyo':'東京','Ayagawa':'綾川','Sumida City':'墨田區','Takamatsu-Chikko':'高松築港','Shin-Kobe':'新神戶','Shin-Osaka':'新大阪',
  'Arrive in Himeji':'抵達姬路','Kansai Airport arrival':'抵達關西機場','Kansai Airport':'關西機場','Kansai-airport':'關西機場','Hotel check-in':'酒店入住','Haruka':'HARUKA 遙號','Sanyo Shinkansen':'山陽新幹線','JR pass exchange':'兌換 JR 周遊券','Kansai-airport Station':'關西機場站','Comfort Hotel Himeji':'姬路康福特酒店','Dinner near Himeji Station':'姬路站附近晚餐','Himeji Station':'姬路站',
  'Kobe shopping & harbour':'神戶購物與海港','Kitano photo walk':'北野散步攝影','Kitano Ijinkan-gai':'北野異人館街','Nunobiki Herb Garden':'布引香草園','Kobe beef & shopping':'神戶牛與購物','Mouriya or Ishida Honten':'Mouriya 或 Ishida 本店','Sannomiya Center-gai':'三宮中心街','Daimaru':'大丸百貨','Pokémon cards':'寶可夢卡牌','Hareruya2 Sannomiya':'晴れる屋2 三宮店','Harbour photos':'海港攝影','Meriken Park':'美利堅公園','Waterfront night views':'海濱夜景','Return to Himeji before 21:00':'21:00 前返回姬路',
  'Tottori sand dunes':'鳥取砂丘','Super Hakuto limited express':'超級白兔號特急','Sand Dunes photos':'砂丘攝影','Tottori Station':'鳥取站','Tottori Sand Dunes':'鳥取砂丘','Gyukotsu ramen':'牛骨拉麵','Hinma or Gottsuo':'Hinma 或 Gottsuo','Museum & Pokémon stop':'美術館與寶可夢','Sand Museum':'砂之美術館','Sandshrew manhole':'穿山鼠渠蓋','Hamasaka':'濱坂','Cards & return to Himeji':'卡牌購物後返回姬路','Card Kingdom':'卡牌王國','Tottori Station area':'鳥取站周邊','Super Hakuto':'超級白兔號',
  'Christmas in Okayama & Himeji':'岡山與姬路聖誕遊','Korakuen Garden':'後樂園','Garden walk & photos':'庭園散步攝影','Okayama Station shops':'岡山站商店','Fashion, cosmetics & cards':'時裝、美妝與卡牌','Aeon Mall Okayama':'岡山 AEON MALL','Card shopping near Okayama Station':'岡山站附近購買卡牌','Return to Himeji':'返回姬路','Himeji Castle exterior photos':'姬路城外觀攝影','Christmas dinner':'聖誕晚餐','Himeji Station area':'姬路站周邊',
  'Slowpoke day':'呆呆獸之旅','Check out & travel to Takamatsu':'退房後前往高松','Marine Liner':'Marine Liner 快速列車','Luggage drop & lunch':'寄存行李與午餐','APA Takamatsu Kawaramachi':'APA 高松瓦町酒店','Room check-in from 15:00':'15:00 起入住','Kotoden & Slowpoke Park':'琴電與呆呆獸公園','Kotoden Kotohira Line':'琴電琴平線','Slowpoke Park':'呆呆獸公園','1 hour + manhole':'1 小時＋渠蓋拍照','Pokémon Center Kagawa':'寶可夢中心香川','Slowpoke merchandise':'呆呆獸商品','Photos':'相片','Cards':'卡牌','City-centre Slowpoke manhole':'市中心呆呆獸渠蓋','Dinner & shopping':'晚餐與購物','Olive-beef yakiniku':'橄欖牛燒肉','Niku no Kindo':'肉の近どう','Marugamemachi arcade':'丸龜町商店街','Cosmetics':'美妝',
  'Hotel checkout':'酒店退房','Checkout deadline: 10:00':'10:00 前退房','Airport':'機場','Airport bus':'機場巴士','Terminal 1':'第一客運大樓','Tokyo accommodation':'東京住宿',
  'Evening':'傍晚','Morning':'上午','Lunch / afternoon':'午餐／下午','Afternoon':'下午','Late morning':'上午稍後','Lunch':'午餐','Early afternoon':'下午較早','Late afternoon':'下午稍後','Before sunset':'日落前','Bus':'巴士','Alternative:':'另一選擇：','Optional:':'可選：','Station':'站'
};
Object.assign(ZH,{
  'Himeji Castle (view from afar)':'姬路城（遠眺）','Hitotoki Christmas Market · Otemae Park':'大手前公園・聖誕市集','Piole Himeji (station mall)':'Piole 姬路商場','Grand Festa Himeji':'姬路 Grand Festa','Don Quijote Himeji RIOS':'唐吉訶德姬路 RIOS 店','Kappa-tei (kaiseki, budget)':'河童亭（懷石料理）','Card Labo Himeji':'卡牌實驗室姬路店','Toreca ST@RT Himeji':'Toreca ST@RT 姬路店',
  'Kobe Hankyu / Daimaru / Marui / OPA':'神戶阪急／大丸／丸井／OPA','Motomachi Shopping Street':'元町商店街','Kobe Harborland umie':'神戶臨海樂園 umie','Kobe Beef Ishida Honten':'神戶牛 Ishida 本店','Mouriya Sannomiya':'Mouriya 三宮店','Meriken Park Christmas Market':'美利堅公園聖誕市集','Nunobiki Herb Garden Illumination':'布引香草園燈飾',
  'Hakuto Shrine (White Rabbit)':'白兔神社','Ramen Gottsuo (gyukotsu)':'Gottsuo 牛骨拉麵','Ramen Hinma':'Hinma 拉麵','Card Kingdom Tottori Ekimae':'卡牌王國鳥取站前店','Sandshrew Manhole · Hamasaka':'濱坂・穿山鼠渠蓋','Okayama Station':'岡山站','Aeon Mall Okayama · Pokémon Store':'岡山 AEON MALL・寶可夢商店','Card Labo Okayama West Exit':'卡牌實驗室岡山西口店',
  'APA Hotel Takamatsu Kawaramachi':'APA 高松瓦町酒店','Kotoden Takamatsu-Chikko Station':'琴電高松築港站','Marugamemachi Arcade · Slowpoke spots':'丸龜町商店街・呆呆獸景點','animate Takamatsu':'animate 高松店','Don Quijote Takamatsu Marugamemachi':'唐吉訶德高松丸龜町店','Takamatsu Mitsukoshi':'高松三越','Udon Baka Ichidai':'手打十段烏冬 Baka 一代','Merikenya Takamatsu Ekimae':'Merikenya 高松站前店','Niku no Kindo · olive beef yakiniku':'肉の近どう・橄欖牛燒肉','Yotteya · honetsukidori yatai':'Yotteya・骨付鳥屋台','Matsushita Seimenjo':'松下製麵所','Ritsurin Garden · Slowpoke stamps':'栗林公園・呆呆獸印章','Takamatsu Airport · Slowpoke corner':'高松機場・呆呆獸專區','Slowpoke Postbox · Central Post Office':'中央郵便局・呆呆獸郵筒','Slowpoke Park Ayagawa':'綾川呆呆獸公園','Takinomiya Michi-no-Eki':'道之驛瀧宮','Yamagoe Udon':'山越烏冬','Kotohira-gu Shrine':'金刀比羅宮','Nakano Udon School':'中野烏冬學校',
  'No allocated expenses':'尚無已分攤開支','No transfers':'無需轉帳','Full screen':'全螢幕','Reset bearing to north':'重設為北方'
});
const ZH_MONTHS = { Jan: '1月', Feb: '2月', Mar: '3月', Apr: '4月', May: '5月', Jun: '6月', Jul: '7月', Aug: '8月', Sep: '9月', Oct: '10月', Nov: '11月', Dec: '12月' };
function t(value){
  if(language!=='zh')return value;
  const text=String(value),trim=text.trim();
  if(ZH[trim])return text.replace(trim,ZH[trim]);
  const dayWithSub = trim.match(/^Day (\d+)\s*·\s*(.+)$/);
  if (dayWithSub) return text.replace(trim, `第 ${dayWithSub[1]} 天 · ${t(dayWithSub[2])}`);
  let out=trim.replace(/^Day (\d+)$/,'第 $1 天')
    .replace(/^(?:Mon|Tue|Wed|Thu|Fri|Sat|Sun),?\s+(\d+)\s+(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)$/, (_, d, m) => `${ZH_MONTHS[m] || m}${d}日`)
    .replace(/^(\d+)\s+(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)$/, (_, d, m) => `${ZH_MONTHS[m] || m}${d}日`)
    .replace(/^By (\d+:\d+)$/,'$1 前');
  if(out!==trim)return text.replace(trim,out);
  if(trim.includes('\n'))return text.split('\n').map(t).join('\n');
  for(const separator of [' · ',' → ',' / ',' & ',' + '])if(trim.includes(separator))return text.replace(trim,trim.split(separator).map(t).join(separator));
  if(trim.startsWith('Alternative: '))return '另一選擇：'+t(trim.slice(13));
  if(trim.startsWith('Optional: '))return '可選：'+t(trim.slice(10));
  return text;
}

Object.assign(ZH,{
  'My trips':'我的旅程','New trip':'新增旅程','New / Import trip':'新增 / 匯入行程','All trips':'所有旅程','Trip name':'旅程名稱','Start date':'開始日期','Number of days':'日數','Currency':'貨幣','Create trip':'建立旅程',
  'Clear all entries':'清除所有項目','Cleared all entries':'已清除所有項目','Keeps trip name, days/dates, currency and members; clears all stops, places and expenses.':'保留旅程名稱、日期、貨幣及成員；清除所有行程項目、地點及開支。','Keeps trip name, days/dates, currency and members; clears all stops, places, expenses and shopping items.':'保留旅程名稱、日期、貨幣及成員；清除所有行程項目、地點、開支及購物清單。','Rename trip':'重新命名','Duplicate trip':'複製旅程','Delete trip':'刪除旅程','Trip options':'旅程選項','Export trip backup':'匯出旅程備份','Import trip backup':'匯入旅程備份','Import trip backup (.json)':'匯入行程備份 (.json)','Export for Google My Maps (KML)':'匯出至 Google My Maps（KML）',
  'Days':'每日行程','Overview':'總覽','All days':'全部日子','Expand all':'全部展開','Collapse all':'全部收起','Add day':'新增一天','Edit day':'編輯日子','Delete day':'刪除這天','Add stop':'新增行程','Edit stop':'編輯行程','Delete stop':'刪除行程','Move up':'上移','Move down':'下移',
  'Time':'時間','Date':'日期','Day title':'當日標題','Area':'地區','Place':'地點','No place':'不連結地點','Day':'日子','Unassigned day':'未分配日子','No stops yet':'尚未有行程',
  'Add place':'新增地點','Edit place':'編輯地點','Delete place':'刪除地點','Open in Google Maps':'在 Google 地圖開啟','Route in Google Maps':'在 Google 地圖規劃路線','Google Maps link':'Google 地圖連結','Find place':'搜尋地點','Pick on map':'在地圖上選擇','Tap the map to set the location.':'點按地圖設定位置','No location yet':'未有位置','Source':'來源','Hours':'營業時間','Japanese name':'日文名稱','Coordinates':'座標','Search results':'搜尋結果','No results. Try the Japanese name or add the city.':'找不到結果，試試日文名稱或加上城市',
  'Import from Xiaohongshu':'從小紅書匯入','Paste note text':'貼上筆記內容','Find places':'找出地點','Area hint':'地區提示','Add selected places':'加入所選地點','No places found in this text. Places are detected from 📍 lines and 地址/店名 labels.':'找不到地點。系統會讀取 📍 及 地址/店名 標示',
  'is a payer or has a fixed share in these expenses. Edit them first, then remove:':'曾付款或在以下開支有自訂分攤，請先修改這些開支再移除：','recalculated':'重新計算',
  'Short links open the exact place in Google Maps, but the map pin needs a location: search the name above or pick on map.':'短連結可直接開啟 Google 地圖地點，但地圖圖釘需要位置：請在上方搜尋名稱或在地圖上選擇。',
  'In 小紅書, open a note → Share → Copy link, then also copy the note text (long-press). Paste both below. Places marked with 📍 or 店名/地址 are picked up.':'在小紅書打開筆記 → 分享 → 複製連結，再長按複製筆記內容，一併貼在下方。系統會讀取 📍 或 店名/地址 標示的地點。',
  'In 小红书, open a note → Share → Copy link, then also copy the note text (long-press). Paste both below. Places marked with 📍 or 店名/地址 are picked up.':'在小紅書打開筆記 → 分享 → 複製連結，再長按複製筆記內容，一併貼在下方。系統會讀取 📍 或 店名/地址 標示的地點。',
  'Location is not available on this device.':'此裝置無法使用定位','Location permission was denied.':'定位權限被拒絕','Place search is unavailable right now.':'暫時無法搜尋地點','Could not save. Browser storage is full or blocked (private mode?).':'未能儲存，瀏覽器儲存空間已滿或被封鎖',
  'No trips yet. Create one to start planning.':'尚未有旅程，建立一個開始計劃吧','Backup file is too large.':'備份檔案太大','Not a trip backup.':'不是旅程備份檔案','Filter by day':'按日子篩選','More':'更多','Name, address or Japanese name':'名稱、地址或日文名稱','Paste a link from Google Maps → Share':'貼上 Google 地圖「分享」連結','Select at least one place.':'請至少選擇一個地點',
  'Settle up':'結算','Delete expense':'刪除開支','Remove':'移除','Spent':'已花費','Balances':'餘額','Edit expense':'編輯開支','paid':'已付','Saved':'已儲存','Deleted':'已刪除',
  'Show my location':'顯示我的位置','Fit all':'顯示全部','places':'個地點','stops':'個行程','Expand':'展開','Collapse':'收起'
});

Object.assign(ZH,{'On map':'地圖','All':'全部','Clear':'清除'});

const originalTexts=new WeakMap(),originalAttributes=new WeakMap();
let EN={};
function rebuildEnMap(){ EN=Object.fromEntries(Object.entries(ZH).map(([en,zh])=>[zh,en])); }
function sourceText(value){const trim=value.trim();return EN[trim]?value.replace(trim,EN[trim]):value;}
// User-entered text (inside .user-text) is never machine-translated.
const SKIP='script,style,.maplibregl-ctrl-attrib,[data-lang],.user-text,input,textarea';
function localize(){
  const walker=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT);
  while(walker.nextNode()){
    const node=walker.currentNode;if(node.parentElement?.closest(SKIP))continue;
    const saved=originalTexts.get(node);
    const source=saved&&node.nodeValue===saved.last?saved.source:sourceText(node.nodeValue);
    const next=t(source);originalTexts.set(node,{source,last:next});if(next!==node.nodeValue)node.nodeValue=next;
  }
  for(const el of document.querySelectorAll('[aria-label],[placeholder],[title]')){
    if(el.closest('.maplibregl-ctrl-attrib,.user-text'))continue;
    const saved=originalAttributes.get(el)||{};
    for(const attr of ['aria-label','placeholder','title']){
      if(!el.hasAttribute(attr))continue;
      const current=el.getAttribute(attr),old=saved[attr],source=old&&old.last===current?old.source:sourceText(current),next=t(source);
      saved[attr]={source,last:next};if(next!==current)el.setAttribute(attr,next);
    }
    originalAttributes.set(el,saved);
  }
}
function setLanguage(lang){
  language=lang;try{localStorage.setItem('trip-lang',lang)}catch{}
  document.documentElement.lang=lang==='zh'?'zh-HK':'en';
  document.querySelectorAll('[data-lang]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.lang===lang)));
  window.dispatchEvent(new Event('langchange'));
  localize();
}
function initLocaleWiring(){
  // Delegated so the toggle keeps working after each screen re-renders.
  document.addEventListener('click',e=>{const b=e.target.closest('[data-lang]');if(b)setLanguage(b.dataset.lang);});
  document.documentElement.lang=language==='zh'?'zh-HK':'en';
  let queued=false;
  new MutationObserver(()=>{if(queued)return;queued=true;requestAnimationFrame(()=>{queued=false;localize();
    document.querySelectorAll('[data-lang]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.lang===language)));});})
    .observe(document.body,{subtree:true,childList:true,characterData:true});
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',initLocaleWiring,{once:true});
else queueMicrotask(initLocaleWiring);

Object.assign(ZH,{'Percent':'百分比','Shares':'份數','Share':'分攤','Paid':'已付','Balance':'結餘','Summary':'摘要','Payments':'已付款記錄','Payment':'付款','Mark paid':'標記已付','Undo':'撤銷','Export CSV':'匯出 CSV','Percentages must add up to 100.':'百分比總和須為 100','Enter a value for at least one member.':'請至少為一位成員輸入數值'});
Object.assign(ZH,{'Optimise route':'優化路線','Sort by time':'按時間排序','Reorder':'調整順序','Done':'完成','Today':'今天','Duplicate':'複製','Route shortened':'路線已縮短','Route is already efficient':'路線已是最短','Already in time order':'已按時間排序','Sorted by time':'已按時間排序','Day deleted':'已刪除當天','Stop deleted':'已刪除行程','Need at least 3 stops with map locations.':'需至少 3 個有地圖位置的行程'});
Object.assign(ZH,{'Bill currency':'帳單貨幣','Amount':'金額','Live rate':'即時匯率','Converted amount':'換算金額','Using FX rate':'使用匯率','Auto-detect language':'自動偵測語言','Scan receipt':'掃描收據','Exchange rate':'匯率','Enter the exchange rate.':'請輸入匯率。','Enter a positive amount.':'請輸入正數金額。','Fetching today’s rate…':'正在取得今日匯率…','No live rate for this currency, enter it.':'此貨幣暫無即時匯率，請手動輸入。','Your rate':'自訂匯率','Check the rate':'請檢查匯率'});

Object.assign(ZH,{'Streets':'街道圖','Simple map':'簡潔地圖','Search 小紅書':'搜尋小紅書','Search 小红书':'搜尋小紅書','Open in the 小紅書 app':'在小紅書 App 打開','Open in the 小红书 app':'在小紅書 App 打開','The keywords are copied. If the app opens its home page, paste them into its search box.':'關鍵字已複製。若 App 只打開首頁，請貼到搜尋框。','Search 小紅書 notes without logging in':'不登入小紅書，改用搜尋引擎找筆記','Search 小红书 notes without logging in':'不登入小紅書，改用搜尋引擎找筆記','Copy keywords':'複製關鍵字','Copied':'已複製','Could not copy':'無法複製','Simple':'簡易','Detailed':'詳細','manual':'手動','Paste a link':'貼上連結','Google Maps or Xiaohongshu link':'Google 地圖或小紅書連結','Paste a Google Maps share link or a 小紅書 share (link with its text). Name, label and location are filled in for you.':'貼上 Google 地圖分享連結，或小紅書分享（連結連同文字）。名稱、分類及位置會自動填入。','Paste a Google Maps share link or a 小红书 share (link with its text). Name, label and location are filled in for you.':'貼上 Google 地圖分享連結，或小紅書分享（連結連同文字）。名稱、分類及位置會自動填入。','Identifying…':'辨識中…','Could not identify a place. Check the link, or use the Detailed tab.':'無法辨識地點。請檢查連結，或使用「詳細」分頁。'});

Object.assign(ZH,{'Find from photos':'用相片／標題找地點','Post title':'帖文標題','Hint: area, station or shop name':'提示：地區、車站或店名','Vision key':'Vision 金鑰','Reading photos…':'讀取相片中…','Searching map…':'搜尋地圖中…','High':'高','Medium':'中','Low':'低','matched':'吻合','area only':'僅地區吻合','Google Maps search':'Google 地圖搜尋','Google search':'Google 搜尋','Google Lens (upload a photo)':'Google Lens（上傳相片）','No candidates. Add a hint such as the area or shop name.':'找不到候選地點。請加入地區或店名等提示。','Google Cloud Vision API key (saved on this device only; leave empty to remove)':'Google Cloud Vision 金鑰（只儲存在此裝置；留空即移除）'});

Object.assign(ZH,{'Not sure what to look for? Pick a style':'不知道買什麼？選一個風格','Search in Japanese':'日文搜尋字','Typical brands':'常見品牌','Typical price':'一般價錢','Find nearby in Google Maps':'在 Google 地圖搜尋附近','Clear styles':'清除風格','Fashion styles':'時裝風格'});

Object.assign(ZH,{'Quick start: pick a vibe':'快速選擇：揀個風格','In Tokyo':'東京','Tokyo Airbnb · Sumida City':'東京 Airbnb・墨田區','Card day: Akihabara & Nakano':'卡牌日：秋葉原與中野','Harajuku & Shibuya fashion':'原宿與澀谷時裝','Machida Super Bazaar & Shimokitazawa':'町田 Super Bazaar 與下北澤','New Year’s Day · hatsumode':'元旦・初詣','Lucky bags & Ikebukuro':'福袋與池袋','Tokyo Station → Shin-Osaka':'東京站 → 新大阪',"New Year's Eve in Sumida":'墨田區跨年'});

Object.assign(ZH,{'For this day':'按當天','Near me':'我附近','Add days to the trip first.':'請先加入日子','Shops near you':'你附近的店','Location unknown':'未知地點',
  'Pick a week and slide to a day to change the shops.':'揀一週再拉到某一天，就會換成那天附近的店','Show all':'顯示全部','No saved shops here yet. Try “More nearby”.':'這裡未有收錄的店，試試「更多附近」',
  'This day has no map location yet. Add a place with a location, or set the day’s Area (e.g. Tokyo).':'這天未有地圖位置。加入有位置的地點，或在「編輯日子」填地區（例如 Tokyo）',
  'More nearby':'更多附近','OpenStreetMap':'OpenStreetMap 即時資料','No other shops found nearby.':'附近找不到其他店','Searching…':'搜尋中…','Search 小紅書 for this area':'在小紅書搜尋這一區','Search 小红书 for this area':'在小紅書搜尋這一區',
  'Import shop list':'匯入店舖清單','Locating…':'定位中…','Live shop search is busy. Try again in a minute.':'即時搜尋繁忙，請稍後再試','Not a shop list.':'不是店舖清單檔案',
  'Day in this week':'這週的哪一天','Week':'全週','all':'全部',
  'Clothes':'服裝','Second-hand':'二手','Shoes':'鞋','Bags':'手袋','Jewellery':'首飾','Accessories':'配飾','Hats':'帽子','Department store':'百貨公司','Mall':'商場','Your plan already has every saved shop here. Try “More nearby”.':'已收錄的店都已在你的行程內，試試「更多附近」','Outside saved cities: tap “More nearby”':'不在已收錄城市：請按「更多附近」'});
Object.assign(ZH,{"Photo": "相片", "小紅書 text": "小紅書文字", "小红书 text": "小紅書文字", "Paste 小紅書 note text": "貼上小紅書筆記文字", "Paste 小红书 note text": "貼上小紅書筆記文字", "Copy the note’s text in the 小紅書 app and paste it here. Nothing is sent to 小紅書.": "在小紅書 App 複製筆記文字後貼到這裡。不會向小紅書傳送任何資料。", "Copy the note’s text in the 小红书 app and paste it here. Nothing is sent to 小红书.": "在小紅書 App 複製筆記文字後貼到這裡。不會向小紅書傳送任何資料。", "Paste a Google Maps share link (or its share text). Name, label and location are filled in for you.": "貼上 Google 地圖分享連結（或分享文字）。名稱、分類及位置會自動填入。", "Not sure what the place is? Send the photo to Google Lens, then type what it finds in the hint box below.": "不確定是哪裡？先把相片交給 Google Lens，再把結果填入下方提示欄。", "Open Google Lens": "打開 Google Lens", "Paste note text or a JSON list": "貼上筆記文字或 JSON 清單", "Or add screenshots of the note": "或加入筆記截圖", "Find shops": "尋找店舖", "Choose a .json file": "選擇 .json 檔案", "Reading screenshot…": "正在讀取截圖…", "Paste text or add a screenshot first.": "請先貼上文字或加入截圖。", "No shops found. Lines like “📍 name｜note” and “地址：…” work best.": "找不到店舖。「📍 店名｜備註」及「地址：…」格式最適合。"});

Object.assign(ZH,{
  'Not signed in':'未登入','Syncing…':'同步中…','Synced':'已同步','Offline: will sync later':'離線：稍後同步','Sync problem':'同步出錯',
  'Sync now':'立即同步','Sign out':'登出','Sign in with Google':'用 Google 登入','Sync trips between your phones':'在你的手機之間同步行程',
  'Signed out. Trips stay on this phone.':'已登出。行程仍保留在這部手機。',
  'Sign in to use AI features.':'請先登入才能使用 AI 功能。','Daily AI limit reached. Try tomorrow.':'今日 AI 用量已達上限，請明天再試。',
  'Thinking…':'思考中…',
  'Read with AI (Gemini): text and screenshots are sent to Google':'用 AI（Gemini）讀取：文字和截圖會傳送到 Google',
  /* Shared trips + Access level */
  'Share trip':'分享行程','Join shared trip':'加入共用行程','Creating share code…':'正在建立分享碼…','Preparing 10-character invite code…':'正在準備 10 位邀請碼…',
  'Access level':'權限設定','Read & Write (can edit)':'可讀寫（可編輯）','Read only (view only)':'唯讀（僅檢視）',
  'Viewers receive live itinerary & approved expense updates (read-only).':'唯讀成員可即時查看行程及已批核開支更新（不可編輯）。',
  'Members can co-edit itinerary stops; expense changes require Owner approval.':'成員可共同編輯行程站點；所有開支及找數變更須經建立者批核。',
  'Copy code':'複製分享碼','Copy invite link':'複製邀請連結','Code copied':'已複製分享碼','Invite link copied':'已複製邀請連結',
  'Share code':'分享碼','Share code or invite link':'10 位邀請碼或邀請連結','Join':'加入','Joined shared trip':'已加入共用行程','Joined shared trip (Read only)':'已加入共用行程（唯讀）',
  'Access: Read only':'權限：唯讀','Access: Read & Write':'權限：協作編輯',
  'Sign in with Google on My trips first.':'請先在「我的旅程」使用 Google 登入。','Sign in with Google first.':'請先使用 Google 登入。',
  'Please sign in with Google first.':'請先使用 Google 登入。','Sign in with Google to share':'用 Google 登入並分享',
  'Sign in with Google to sync this trip, bind your Gmail as Trip Owner, and generate a 10-character invite code.':'使用 Google 登入即可同步旅程、將你的 Gmail 綁定為旅程建立者，並產生 10 位安全邀請碼。',
  'Activity & changes':'協作動態與變更','Read-only shared trip.':'此共用行程為唯讀模式。',
  'Only the trip owner can approve expenses.':'只有旅程建立者可批核開支。','Only the trip owner can change sharing rules.':'只有旅程建立者可更改分享設定。',
  'Only the trip owner can rotate the share code.':'只有旅程建立者可重設分享碼。','Only the trip owner can remove members.':'只有旅程建立者可移除成員。',
  'Trip not found':'找不到此旅程','Private vault trips cannot be shared.':'私密保險庫旅程無法分享。','Trip is not shared yet.':'此旅程尚未分享。','Shared trip payload is invalid.':'共用旅程資料格式無效。','Could not update access':'未能更新權限','Could not share trip. Check Firestore rules.':'未能分享旅程，請檢查權限設定。','Could not join trip.':'未能加入旅程。','Sign-in failed':'登入失敗',
  'Share code not found.':'找不到此邀請碼。','Enter a valid 10-character share code or invite link.':'請輸入有效的 10 位邀請碼或邀請連結。'
});

Object.assign(ZH,{
  'Route':'路線','Numbered route':'編號路線','Tap places on the map in order. 1 = start, the last one = end.':'按次序點按地圖上的地點。1 = 起點，最後一個 = 終點。','Pick one more place':'再選一個地點','Get directions':'取得路線','Travel mode':'交通方式','Drive':'駕車','Transit':'公共交通','Walk':'步行','Bike':'單車',
  'Google Maps allows up to 11 points: a start, 9 stops and an end.':'Google 地圖最多 11 個點：起點、9 個中途點和終點。','Dark map':'深色地圖',
  'Stop removed':'已移除行程','Tap a stop to edit · swipe right to remove':'點一下行程即可編輯 · 向右滑動即可移除',
  'Pace':'節奏','Relaxed':'悠閒','Balanced':'均衡','Packed':'緊湊','Add':'加入'
});

Object.assign(ZH, {'Search saved places, or type a new one':'搜尋已儲存地點，或輸入新地點','Links this stop to a pin on the map. Leave empty for a plain stop.':'將此行程連結到地圖上的地點。留空則為一般行程。','no pin':'未設定位置','Change place':'更換地點','Clear place':'清除地點','No saved place matches.':'沒有符合的已儲存地點。','Add as a new place':'新增為新地點','Find on the map':'在地圖上搜尋','No pin yet. You can set it later.':'尚無位置，之後可再設定。','Searches OpenStreetMap and keeps the pin.':'搜尋 OpenStreetMap 並保留位置。','Smart GPS & route-aware search with pin preview.':'支援 GPS 及行程路線的智能搜尋與圖釘預覽。','Suggested':'建議','All places':'所有地點','Type to search the rest.':'輸入文字搜尋其餘地點。','No saved places yet. Type a name to add one.':'尚無已儲存地點，輸入名稱即可新增。'});
Object.assign(ZH, {'Drag to reorder':'拖曳排序','Map place':'地圖地點',"This day's places":'本日地點','Other saved places':'其他已儲存地點','Links this stop to a pin on the map. Pick a saved place, or leave empty.':'將此行程連結到地圖上的地點。可選擇已儲存的地點，或留空。','Reorder: drag the ⠿ handle on the Days tab. Remove: tap the bin or swipe the stop to the right.':'排序：在「每日行程」按「排序」，再拖曳把手。移除：將行程向左滑動。'});
Object.assign(ZH, {'Light Map':'淺色地圖','Normal Map':'一般地圖','Map style':'地圖樣式','Focus city':'聚焦城市','All cities':'所有城市','Place description':'地點詳情','No visible pins. Clear the filters.':'沒有符合篩選條件的圖釘，請清除篩選後再試。'});

Object.assign(ZH, {'Add a day first':'請先新增一天','e.g. Kyoto Autumn Trip':'例如：京都賞楓之旅','e.g. Kyoto':'例如：京都'});
Object.assign(ZH,{'Days CSV':'行程 CSV','Import CSV':'匯入 CSV','Blank template':'空白範本','Columns':'欄位','Export and import use the same columns, so an exported file can be edited and imported again. Importing only adds; stops already in the trip are skipped.':'匯出與匯入使用相同欄位，匯出的檔案可修改後再匯入。匯入只會新增，已存在的行程會略過。','Quick entry':'快速輸入','Fill in a stop, tap tags, press Add row. Download the rows as a CSV, or add them to this trip now.':'填寫行程、點按標籤、按「新增列」。可下載成 CSV，或直接加入此旅程。','New day after the last':'最後一天之後新增一天','Type, or pick a saved place':'輸入，或選擇已存地點','Add row':'新增列','Download rows':'下載列表','Add to this trip':'加入此旅程','Imported':'已匯入','new days':'個新日子','skipped':'略過','warnings':'個警告','Enter a title or a map place.':'請輸入標題或地圖地點。','Header row not recognised. Use the template columns.':'無法辨識標題列，請使用範本欄位。','Header row not recognised. Need at least Item and Amount columns.':'無法辨識標題列，至少需要「項目」及「金額」兩欄。','Nothing new: those stops are already in the trip.':'沒有新內容：這些行程已在旅程中。','No stops found in the file.':'檔案中找不到行程。','The file has no rows.':'檔案沒有資料列。','File is too large.':'檔案太大。'});

Object.assign(ZH,{'Find Nearby':'搜尋附近'});

Object.assign(ZH,{'Choose CSV file':'選擇 CSV 檔案','Quick entry is built in: pick Time, Category, Map place and up to three Tags from dropdowns.':'已內建快速輸入：可從下拉選單選擇時間、類別、地圖地點和最多三個標籤。','Download sample Excel / Sheets template':'下載範例 Excel／Google Sheets 範本','Preview':'預覽','Preview rows':'預覽列表','Import':'匯入','Choose another file':'選擇其他檔案','New':'新增','Already there':'已存在','New day':'新日子','Error':'錯誤','new stops':'個新行程','already there':'已存在','rows with errors':'列有錯誤','more rows':'列未顯示','Exported':'已匯出','days':'天','Nothing to export yet.':'暫時沒有可匯出的內容。','The file is not UTF-8; it was read as Big5. Check that the text looks right.':'檔案不是 UTF-8，已以 Big5 讀取，請確認文字是否正確。','Export and import use the same columns, so an exported file can be edited and imported again. Importing only adds; stops already in the trip are skipped. You see a preview before anything is saved.':'匯出與匯入使用相同欄位，匯出的檔案可修改後再匯入。匯入只會新增，已存在的行程會略過；儲存前會先顯示預覽。'});

Object.assign(ZH,{'Export Excel':'匯出 Excel','Building Excel…':'正在建立 Excel…','Could not load the Excel library. Connect once, then try again.':'無法載入 Excel 元件，請連線後再試一次。'});
Object.assign(ZH,{'Whole trip':'整個行程','Whole week':'全週','Day of the trip':'行程中的哪一天','Tap the receipt where the total is':'在收據上點按總額位置','Receipt total':'收據總額','Found on the receipt':'在收據上找到','Tap the total on the receipt to change it':'如不正確，請在收據上點按總額','No total found. Tap the total on the receipt.':'找不到總額，請在收據上點按總額。'});
Object.assign(ZH,{'Receipt photo':'收據相片','Zoom':'放大','Picked by you':'由你選擇','No amount there. Tap the number itself, or zoom in.':'該處沒有金額，請點按數字本身，或先放大。'});

Object.assign(ZH,{'File ready':'檔案已準備好','Save or share file':'儲存或分享檔案','Could not open the share sheet.':'無法開啟分享選單。','Download the blank template':'下載空白範本','Headers and one empty row per trip day. Fill it in with Excel, Numbers or Google Sheets, then save as CSV.':'含標題列，每個行程日一行空白。用 Excel、Numbers 或 Google Sheets 填寫後，另存為 CSV。','Download blank template':'下載空白範本','Import the filled-in file':'匯入已填好的檔案','You see a preview before anything is saved.':'儲存前會先顯示預覽。','shows filled-in example rows.':'會顯示已填好的示例。','Could not load the Excel library. Try again in a moment.':'無法載入 Excel 元件，請稍後再試。'});

Object.assign(ZH,{'Import / template':'匯入／範本','Import from file':'從檔案匯入','Download Excel / Sheets template':'下載 Excel／Google Sheets 範本','Plain CSV template instead':'改用純 CSV 範本','Choose file':'選擇檔案','Reading Excel…':'正在讀取 Excel…','An Excel file with colours, dropdowns and one row per trip day. Opens in Excel, Numbers and Google Sheets (File → Import → Upload) with the formatting kept.':'附顏色與下拉選單的 Excel 檔，每個旅程日一列。可在 Excel、Numbers、Google Sheets（檔案 → 匯入 → 上傳）開啟，格式會保留。','Choose the .xlsx (in Google Sheets: File → Download → Microsoft Excel) or a .csv. You see a preview before anything is saved.':'選擇 .xlsx（Google Sheets：檔案 → 下載 → Microsoft Excel）或 .csv。儲存前會先預覽。'});

Object.assign(ZH,{
  'Flight':'航班','Train':'火車','Transfer':'接駁交通','Hotel & stay':'住宿','Food & drink':'餐飲','Sights & culture':'景點・文化','Activity & tour':'活動・旅遊團',
  'Hobby & collectibles':'興趣・收藏','Special interest':'特別主題','Free time':'自由活動','Type':'類型','Auto':'自動',
  'Mark visited':'標記已去過','✓ Visited':'✓ 已去過',
  'Edit':'編輯','Stop':'行程','Sort':'排序','Scan':'掃描','Scan receipt(s)':'掃描收據',
  'Import & Export':'匯入與匯出','Lock editing (read-only)':'鎖定編輯（唯讀）','Unlock editing':'解除編輯鎖定',
  'Lock private vault':'鎖定私密保險庫','Export trip backup (.json)':'匯出旅程備份 (.json)',
  'Private vault trips cannot be deleted here — use Lock private vault.':'私密保險庫旅程無法在此刪除，請使用「鎖定私密保險庫」。',
  'Swipe left on a stop to remove (with Undo) or swipe right to quick-edit.':'向左滑動行程可移除（支援撤銷），向右滑動可快速編輯。',
  'Delete':'刪除','Quick edit':'快速編輯',
  'Trip is locked (read-only). Unlock editing first.':'行程已鎖定（唯讀）。請先解除編輯鎖定。',
  'Map tiles loading…':'正在載入地圖…','Switching to standard map tiles…':'正在切換至標準地圖…',
  'Location permission denied':'定位權限被拒絕','Location unavailable':'無法取得定位',
  'Import expenses':'匯入開支','expenses':'筆開支','No expenses found in the file.':'檔案中找不到開支。',
  'Use this pin':'使用此圖釘','Clean unused places':'清理未使用的地點',
  'members':'位成員','new expenses':'筆新開支','new members':'位新成員',
  'Enter a valid Gmail / email address.':'請輸入有效的 Gmail／電郵地址。',
  'An Excel file laid out like the Days template, with matching colours, dropdowns for Category, Who paid and How to split, and a dedicated Members & Info sheet.':'與行程範本格式一致的 Excel 檔，附分類、付款人及分帳方式下拉選單與成員設定頁。',
  'shows filled-in sample expenses across categories and split types.':'會顯示涵蓋不同分類與分帳方式的示範開支。',
  'Importing only adds; matching expenses already in the trip are skipped.':'匯入只會新增項目，旅程中已存在的相同開支會自動略過。'
});

rebuildEnMap();
