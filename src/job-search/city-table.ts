/**
 * Codes job sites give to cities, read on 2026-12-24 from public lists of BOSS and 51job and from the
 * page titles of Zhaopin. Zero or empty: not known, so the city is left out of the address.
 */
export type CityRow = readonly [
  zh: string, en: string, province: string, gb: string, boss: number, zhaopin: number, job51: string,
];

export const CITY_ROWS: readonly CityRow[] = [
  ["北京", "Beijing", "北京", "110000", 101010100, 530, "010000"],
  ["上海", "Shanghai", "上海", "310000", 101020100, 538, "020000"],
  ["深圳", "Shenzhen", "广东", "440300", 101280600, 765, "040000"],
  ["广州", "Guangzhou", "广东", "440100", 101280100, 763, "030200"],
  ["杭州", "Hangzhou", "浙江", "330100", 101210100, 653, "080200"],
  ["成都", "Chengdu", "四川", "510100", 101270100, 801, "090200"],
  ["南京", "Nanjing", "江苏", "320100", 101190100, 635, "070200"],
  ["武汉", "Wuhan", "湖北", "420100", 101200100, 736, "180200"],
  ["西安", "Xi'an", "陕西", "610100", 101110100, 854, "200200"],
  ["重庆", "Chongqing", "重庆", "500000", 101040100, 551, "060000"],
  ["天津", "Tianjin", "天津", "120000", 101030100, 531, "050000"],
  ["苏州", "Suzhou", "江苏", "320500", 101190400, 639, "070300"],
  ["长沙", "Changsha", "湖南", "430100", 101250100, 749, "190200"],
  ["郑州", "Zhengzhou", "河南", "410100", 101180100, 719, "170200"],
  ["青岛", "Qingdao", "山东", "370200", 101120200, 703, "120300"],
  ["厦门", "Xiamen", "福建", "350200", 101230200, 682, "110300"],
  ["合肥", "Hefei", "安徽", "340100", 101220100, 664, "150200"],
  ["宁波", "Ningbo", "浙江", "330200", 101210400, 654, "080300"],
  ["无锡", "Wuxi", "江苏", "320200", 101190200, 636, "070400"],
  ["佛山", "Foshan", "广东", "440600", 101280800, 768, "030600"],
  ["东莞", "Dongguan", "广东", "441900", 101281600, 779, "030800"],
  ["珠海", "Zhuhai", "广东", "440400", 101280700, 0, "030500"],
  ["惠州", "Huizhou", "广东", "441300", 101280300, 0, "030300"],
  ["中山", "Zhongshan", "广东", "442000", 101281700, 0, "030700"],
  ["福州", "Fuzhou", "福建", "350100", 101230100, 0, "110200"],
  ["济南", "Jinan", "山东", "370100", 101120100, 702, "120200"],
  ["大连", "Dalian", "辽宁", "210200", 101070200, 600, "230300"],
  ["沈阳", "Shenyang", "辽宁", "210100", 101070100, 599, "230200"],
  ["哈尔滨", "Harbin", "黑龙江", "230100", 101050100, 0, "220200"],
  ["长春", "Changchun", "吉林", "220100", 101060100, 0, "240200"],
  ["石家庄", "Shijiazhuang", "河北", "130100", 101090100, 0, "160200"],
  ["太原", "Taiyuan", "山西", "140100", 101100100, 0, "210200"],
  ["南昌", "Nanchang", "江西", "360100", 101240100, 0, "130200"],
  ["昆明", "Kunming", "云南", "530100", 101290100, 0, "250200"],
  ["贵阳", "Guiyang", "贵州", "520100", 101260100, 0, "260200"],
  ["南宁", "Nanning", "广西", "450100", 101300100, 0, "140200"],
  ["海口", "Haikou", "海南", "460100", 101310100, 0, "100200"],
  ["兰州", "Lanzhou", "甘肃", "620100", 101160100, 0, "270200"],
  ["常州", "Changzhou", "江苏", "320400", 101191100, 0, "070500"],
  ["南通", "Nantong", "江苏", "320600", 101190500, 0, "070900"],
  ["嘉兴", "Jiaxing", "浙江", "330400", 101210300, 0, "080700"],
  ["温州", "Wenzhou", "浙江", "330300", 101210700, 0, "080400"],
  ["香港", "Hong Kong", "香港", "", 101320300, 0, "330000"],
  ["澳门", "Macau", "澳门", "", 101330100, 0, "340000"],
];

/** Other places that people search for in both languages. */
export const OVERSEAS_ROWS: ReadonlyArray<readonly [zh: string, en: string]> = [
  ["新加坡", "Singapore"], ["台北", "Taipei"], ["东京", "Tokyo"], ["首尔", "Seoul"], ["吉隆坡", "Kuala Lumpur"],
  ["曼谷", "Bangkok"], ["雅加达", "Jakarta"], ["悉尼", "Sydney"], ["墨尔本", "Melbourne"], ["伦敦", "London"],
  ["巴黎", "Paris"], ["柏林", "Berlin"], ["慕尼黑", "Munich"], ["阿姆斯特丹", "Amsterdam"], ["都柏林", "Dublin"],
  ["苏黎世", "Zurich"], ["迪拜", "Dubai"], ["纽约", "New York"], ["旧金山", "San Francisco"], ["西雅图", "Seattle"],
  ["洛杉矶", "Los Angeles"], ["波士顿", "Boston"], ["多伦多", "Toronto"], ["温哥华", "Vancouver"],
  ["美国", "United States"], ["英国", "United Kingdom"], ["日本", "Japan"], ["韩国", "South Korea"], ["加拿大", "Canada"],
  ["澳大利亚", "Australia"], ["德国", "Germany"], ["法国", "France"], ["荷兰", "Netherlands"], ["爱尔兰", "Ireland"], ["瑞士", "Switzerland"],
  ["马来西亚", "Malaysia"], ["泰国", "Thailand"], ["越南", "Vietnam"], ["印度尼西亚", "Indonesia"], ["阿联酋", "United Arab Emirates"],
];

/**
 * Every province with its administrative code (GB/T 2260), also those without a city above:
 * "Taicang, Jiangsu, China" is not near Shenzhen.
 */
export const PROVINCE_ROWS: ReadonlyArray<readonly [zh: string, en: string, gb: string]> = [
  ["北京", "Beijing", "110000"], ["天津", "Tianjin", "120000"], ["河北", "Hebei", "130000"], ["山西", "Shanxi", "140000"],
  ["内蒙古", "Inner Mongolia", "150000"], ["辽宁", "Liaoning", "210000"], ["吉林", "Jilin", "220000"], ["黑龙江", "Heilongjiang", "230000"],
  ["上海", "Shanghai", "310000"], ["江苏", "Jiangsu", "320000"], ["浙江", "Zhejiang", "330000"], ["安徽", "Anhui", "340000"],
  ["福建", "Fujian", "350000"], ["江西", "Jiangxi", "360000"], ["山东", "Shandong", "370000"], ["河南", "Henan", "410000"],
  ["湖北", "Hubei", "420000"], ["湖南", "Hunan", "430000"], ["广东", "Guangdong", "440000"], ["广西", "Guangxi", "450000"],
  ["海南", "Hainan", "460000"], ["重庆", "Chongqing", "500000"], ["四川", "Sichuan", "510000"], ["贵州", "Guizhou", "520000"],
  ["云南", "Yunnan", "530000"], ["西藏", "Tibet", "540000"], ["陕西", "Shaanxi", "610000"], ["甘肃", "Gansu", "620000"],
  ["青海", "Qinghai", "630000"], ["宁夏", "Ningxia", "640000"], ["新疆", "Xinjiang", "650000"], ["香港", "Hong Kong", ""], ["澳门", "Macau", ""],
];
