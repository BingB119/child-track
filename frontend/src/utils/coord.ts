/**
 * ============================================================
 * coord.ts — 坐标系转换工具模块
 * ============================================================
 *
 * 【模块职责】
 *   将浏览器 GPS 定位得到的 WGS84 坐标，转换为国内地图可用的 GCJ-02 坐标。
 *
 * 【为什么需要】
 *   浏览器 navigator.geolocation 返回的是 WGS84 坐标（GPS 国际标准）；
 *   高德地图 / 腾讯地图在国内使用 GCJ-02 加密坐标（俗称「火星坐标系」）；
 *   两者在中国大陆直接叠加显示会偏移约 300~500 米，因此上传/展示前必须转换。
 *
 * 【算法来源】
 *   国测局 GCJ-02 加密算法的公开实现，纯数学运算，无网络请求。
 *
 * 【对外接口】
 *   wgs84ToGcj02(lng, lat) — 唯一导出函数，供定位、地图等模块调用。
 */

// ────────────────────────────────────────────────────────────
// 椭球与区域常量（GCJ-02 算法固定参数）
// ────────────────────────────────────────────────────────────

/** 克拉索夫斯基椭球长半轴（米） */
// 声明 A
const A = 6378245.0;
/** 第一偏心率平方 */
// 声明 EE
const EE = 0.00669342162296594323;

// ────────────────────────────────────────────────────────────
// 内部辅助函数（不对外导出）
// ────────────────────────────────────────────────────────────

/**
 * 判断坐标是否在中国境外。
 * 境外坐标不进行 GCJ 偏移，直接返回原经纬度。
 */
// 函数 outOfChina
function outOfChina(lng: number, lat: number): boolean {
  // 返回
  return !(lng > 73.66 && lng < 135.05 && lat > 3.86 && lat < 53.55);
// 结束代码块
}

/** 纬度方向的偏移量计算（算法中间步骤） */
// 函数 transformLat
function transformLat(x: number, y: number): number {
  // 声明 ret
  let ret = -100.0 + 2.0 * x + 3.0 * y + 0.2 * y * y + 0.1 * x * y + 0.2 * Math.sqrt(Math.abs(x));
  // 执行 ret += ((20.0 * Math.sin(6.0 * x * Math.PI…
  ret += ((20.0 * Math.sin(6.0 * x * Math.PI) + 20.0 * Math.sin(2.0 * x * Math.PI)) * 2.0) / 3.0;
  // 执行 ret += ((20.0 * Math.sin(y * Math.PI) + 40…
  ret += ((20.0 * Math.sin(y * Math.PI) + 40.0 * Math.sin((y / 3.0) * Math.PI)) * 2.0) / 3.0;
  // 执行 ret +=
  ret +=
    // 执行 ((160.0 * Math.sin((y / 12.0) * Math.PI) +…
    ((160.0 * Math.sin((y / 12.0) * Math.PI) + 320 * Math.sin((y * Math.PI) / 30.0)) * 2.0) / 3.0;
  // 返回
  return ret;
// 结束代码块
}

/** 经度方向的偏移量计算（算法中间步骤） */
// 函数 transformLng
function transformLng(x: number, y: number): number {
  // 声明 ret
  let ret = 300.0 + x + 2.0 * y + 0.1 * x * x + 0.1 * x * y + 0.1 * Math.sqrt(Math.abs(x));
  // 执行 ret += ((20.0 * Math.sin(6.0 * x * Math.PI…
  ret += ((20.0 * Math.sin(6.0 * x * Math.PI) + 20.0 * Math.sin(2.0 * x * Math.PI)) * 2.0) / 3.0;
  // 执行 ret += ((20.0 * Math.sin(x * Math.PI) + 40…
  ret += ((20.0 * Math.sin(x * Math.PI) + 40.0 * Math.sin((x / 3.0) * Math.PI)) * 2.0) / 3.0;
  // 执行 ret +=
  ret +=
    // 执行 ((150.0 * Math.sin((x / 12.0) * Math.PI) +…
    ((150.0 * Math.sin((x / 12.0) * Math.PI) + 300.0 * Math.sin((x / 30.0) * Math.PI)) * 2.0) / 3.0;
  // 返回
  return ret;
// 结束代码块
}

// ────────────────────────────────────────────────────────────
// 对外导出：WGS84 → GCJ-02
// ────────────────────────────────────────────────────────────

/**
 * 将 WGS84 经纬度转换为 GCJ-02（火星坐标）。
 *
 * @param lng WGS84 经度（东经为正）
 * @param lat WGS84 纬度（北纬为正）
 * @returns 元组 [GCJ-02 经度, GCJ-02 纬度]；境外则返回原值
 */
// 导出 function wgs84ToGcj02(lng: number, lat: number):
export function wgs84ToGcj02(lng: number, lat: number): [number, number] {
  // 中国境外：不做偏移
  if (outOfChina(lng, lat)) return [lng, lat];

  // 以 (105°, 35°) 为参考点计算偏移量
  let dLat = transformLat(lng - 105.0, lat - 35.0);
  // 声明 dLng
  let dLng = transformLng(lng - 105.0, lat - 35.0);

  // 按椭球曲率将偏移量换算为度数
  const radLat = (lat / 180.0) * Math.PI;
  // 声明 magic
  let magic = Math.sin(radLat);
  // 执行 magic = 1 - EE * magic * magic;
  magic = 1 - EE * magic * magic;
  // 声明 sqrtMagic
  const sqrtMagic = Math.sqrt(magic);
  // 执行 dLat = (dLat * 180.0) / (((A * (1 - EE)) /…
  dLat = (dLat * 180.0) / (((A * (1 - EE)) / (magic * sqrtMagic)) * Math.PI);
  // 执行 dLng = (dLng * 180.0) / ((A / sqrtMagic) *…
  dLng = (dLng * 180.0) / ((A / sqrtMagic) * Math.cos(radLat) * Math.PI);

  // 返回
  return [lng + dLng, lat + dLat];
// 结束代码块
}
