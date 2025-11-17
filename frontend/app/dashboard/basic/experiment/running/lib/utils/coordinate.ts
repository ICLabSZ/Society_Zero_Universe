const PI = Math.PI;
const a = 6378245.0;
const ee = 0.00669342162296594323;

/**
 * 判断是否在国内，不在国内则不做偏移
 * @param lng 经度
 * @param lat 纬度
 * @returns {boolean}
 */
const out_of_china = (lng: number, lat: number): boolean => {
  const latNum = +lat;
  const lngNum = +lng;
  // 纬度3.86~53.55,经度73.66~135.05
  return !(lngNum > 73.66 && lngNum < 135.05 && latNum > 3.86 && latNum < 53.55);
};

const transformlat = (lng: number, lat: number): number => {
  const latNum = +lat;
  const lngNum = +lng;
  let ret = -100.0 + 2.0 * lngNum + 3.0 * latNum + 0.2 * latNum * latNum + 0.1 * lngNum * latNum + 0.2 * Math.sqrt(Math.abs(lngNum));
  ret += (20.0 * Math.sin(6.0 * lngNum * PI) + 20.0 * Math.sin(2.0 * lngNum * PI)) * 2.0 / 3.0;
  ret += (20.0 * Math.sin(latNum * PI) + 40.0 * Math.sin(latNum / 3.0 * PI)) * 2.0 / 3.0;
  ret += (160.0 * Math.sin(latNum / 12.0 * PI) + 320 * Math.sin(latNum * PI / 30.0)) * 2.0 / 3.0;
  return ret;
};

const transformlng = (lng: number, lat: number): number => {
  const latNum = +lat;
  const lngNum = +lng;
  let ret = 300.0 + lngNum + 2.0 * latNum + 0.1 * lngNum * lngNum + 0.1 * lngNum * latNum + 0.1 * Math.sqrt(Math.abs(lngNum));
  ret += (20.0 * Math.sin(6.0 * lngNum * PI) + 20.0 * Math.sin(2.0 * lngNum * PI)) * 2.0 / 3.0;
  ret += (20.0 * Math.sin(lngNum * PI) + 40.0 * Math.sin(lngNum / 3.0 * PI)) * 2.0 / 3.0;
  ret += (150.0 * Math.sin(lngNum / 12.0 * PI) + 300.0 * Math.sin(lngNum / 30.0 * PI)) * 2.0 / 3.0;
  return ret;
};

/**
 * WGS84转GCj02
 * @param lng 经度
 * @param lat 纬度
 * @returns {[number, number]} 转换后的经纬度数组
 */
export const wgs84togcj02 = (lng: number, lat: number): { lng: number; lat: number } => {
  const latNum = +lat;
  const lngNum = +lng;

  if (out_of_china(lngNum, latNum)) {
    return { lng: lngNum, lat: latNum };
  } else {
    const dlat = transformlat(lngNum - 105.0, latNum - 35.0);
    const dlng = transformlng(lngNum - 105.0, latNum - 35.0);
    const radlat = latNum / 180.0 * PI;
    const magic = Math.sin(radlat);
    const magicNum = 1 - ee * magic * magic;
    const sqrtmagic = Math.sqrt(magicNum);
    const dlatNum = (dlat * 180.0) / ((a * (1 - ee)) / (magicNum * sqrtmagic) * PI);
    const dlngNum = (dlng * 180.0) / (a / sqrtmagic * Math.cos(radlat) * PI);
    const mglat = latNum + dlatNum;
    const mglng = lngNum + dlngNum;
    return { lng: mglng, lat: mglat };
  }
};
