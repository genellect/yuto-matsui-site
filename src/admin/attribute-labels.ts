import type { Attribute } from "./metrics";

// GA4 answers in English. A value without an entry is shown as GA4 names it.
const prefectures: Record<string, string> = {
  Hokkaido: "北海道", Aomori: "青森", Iwate: "岩手", Miyagi: "宮城", Akita: "秋田", Yamagata: "山形", Fukushima: "福島",
  Ibaraki: "茨城", Tochigi: "栃木", Gunma: "群馬", Saitama: "埼玉", Chiba: "千葉", Tokyo: "東京", Kanagawa: "神奈川",
  Niigata: "新潟", Toyama: "富山", Ishikawa: "石川", Fukui: "福井", Yamanashi: "山梨", Nagano: "長野", Gifu: "岐阜", Shizuoka: "静岡", Aichi: "愛知",
  Mie: "三重", Shiga: "滋賀", Kyoto: "京都", Osaka: "大阪", Hyogo: "兵庫", Nara: "奈良", Wakayama: "和歌山",
  Tottori: "鳥取", Shimane: "島根", Okayama: "岡山", Hiroshima: "広島", Yamaguchi: "山口", Tokushima: "徳島", Kagawa: "香川", Ehime: "愛媛", Kochi: "高知",
  Fukuoka: "福岡", Saga: "佐賀", Nagasaki: "長崎", Kumamoto: "熊本", Oita: "大分", Miyazaki: "宮崎", Kagoshima: "鹿児島", Okinawa: "沖縄"
};
const countries: Record<string, string> = {
  Japan: "日本", "United States": "アメリカ", "United Kingdom": "イギリス", China: "中国", "South Korea": "韓国", Taiwan: "台湾", "Hong Kong": "香港",
  Singapore: "シンガポール", India: "インド", Germany: "ドイツ", France: "フランス", Canada: "カナダ", Australia: "オーストラリア"
};
const labels: Record<Attribute, Record<string, string>> = {
  region: { ...prefectures, ...countries },
  source: { "(direct)": "直接", google: "Google", bing: "Bing", yahoo: "Yahoo!", ig: "Instagram", "l.instagram.com": "Instagram（リンク）", "github.com": "GitHub", "t.co": "X" },
  device: { desktop: "PC", mobile: "スマートフォン", tablet: "タブレット", "smart tv": "テレビ" },
  visit: { new: "新規", returning: "再訪" },
  language: { Japanese: "日本語", English: "英語", Chinese: "中国語", Korean: "韓国語" }
};

export const attributeLabel = (attribute: Attribute, value: string) => labels[attribute][value] ?? value;
