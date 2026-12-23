// 일출·일몰 천문 계산. 미국 해양대기청(NOAA) Global Monitoring Laboratory의 Solar Calculator 식을 그대로 옮겼다.
// 출처: https://gml.noaa.gov/grad/solcalc/calcdetails.html (Jean Meeus, Astronomical Algorithms 기반)
// 고도 0 m, 표준 대기 굴절(지평선 아래 0.833°)을 쓴다. 산 위에서 보는 실제 일몰은 지형에 따라 몇 분 다를 수 있다.
// 서버(Node)와 브라우저가 같은 파일을 쓰므로 Node 전용 모듈을 가져오지 않는다.

const rad = (d) => (d * Math.PI) / 180;
const deg = (r) => (r * 180) / Math.PI;

function julianDay(y, m, d) {
  if (m <= 2) {
    y -= 1;
    m += 12;
  }
  const a = Math.floor(y / 100);
  const b = 2 - a + Math.floor(a / 4);
  return Math.floor(365.25 * (y + 4716)) + Math.floor(30.6001 * (m + 1)) + d + b - 1524.5;
}

// jd(율리우스일, UT) 시각의 태양 적위(도)와 균시차(분)
function solar(jd) {
  const t = (jd - 2451545) / 36525;
  const l0 = (((280.46646 + t * (36000.76983 + t * 0.0003032)) % 360) + 360) % 360;
  const m = 357.52911 + t * (35999.05029 - 0.0001537 * t);
  const e = 0.016708634 - t * (0.000042037 + 0.0000001267 * t);
  const c = Math.sin(rad(m)) * (1.914602 - t * (0.004817 + 0.000014 * t)) + Math.sin(rad(2 * m)) * (0.019993 - 0.000101 * t) + Math.sin(rad(3 * m)) * 0.000289;
  const omega = 125.04 - 1934.136 * t;
  const lambda = l0 + c - 0.00569 - 0.00478 * Math.sin(rad(omega));
  const eps0 = 23 + (26 + (21.448 - t * (46.815 + t * (0.00059 - t * 0.001813))) / 60) / 60;
  const eps = eps0 + 0.00256 * Math.cos(rad(omega));
  const decl = deg(Math.asin(Math.sin(rad(eps)) * Math.sin(rad(lambda))));
  const y = Math.tan(rad(eps / 2)) ** 2;
  const eqTime =
    4 *
    deg(
      y * Math.sin(2 * rad(l0)) -
        2 * e * Math.sin(rad(m)) +
        4 * e * y * Math.sin(rad(m)) * Math.cos(2 * rad(l0)) -
        0.5 * y * y * Math.sin(4 * rad(l0)) -
        1.25 * e * e * Math.sin(2 * rad(m)),
    );
  return { decl, eqTime };
}

// 해가 zenith(도)에 오는 시각을 UTC 자정부터의 분으로. rising=true면 아침, false면 저녁. 극야·백야면 null.
function eventUtcMinutes(jd0, lat, lon, zenith, rising) {
  let minutes = 720 - 4 * lon; // 첫 추정: 태양 남중
  for (let i = 0; i < 3; i++) {
    const { decl, eqTime } = solar(jd0 + minutes / 1440);
    const cosHa = Math.cos(rad(zenith)) / (Math.cos(rad(lat)) * Math.cos(rad(decl))) - Math.tan(rad(lat)) * Math.tan(rad(decl));
    if (cosHa > 1 || cosHa < -1) return null;
    const ha = deg(Math.acos(cosHa));
    minutes = 720 - 4 * (lon + (rising ? ha : -ha)) - eqTime;
  }
  return minutes;
}

/**
 * 날짜(YYYY-MM-DD, 그 지역 날짜)와 좌표의 일출·일몰·시민박명 끝 시각.
 * 반환값은 그 날 현지 자정부터의 분(소수). 기본 시간대는 한국 표준시(UTC+9, 일광 절약 없음).
 */
export function sunTimes(date, lat, lon, tzOffsetMinutes = 540) {
  const [y, m, d] = date.split('-').map(Number);
  const jd0 = julianDay(y, m, d); // 그 날 0시 UT
  const local = (utc) => (utc == null ? null : utc + tzOffsetMinutes);
  return {
    sunrise: local(eventUtcMinutes(jd0, lat, lon, 90.833, true)),
    sunset: local(eventUtcMinutes(jd0, lat, lon, 90.833, false)),
    civilDusk: local(eventUtcMinutes(jd0, lat, lon, 96, false)),
  };
}
