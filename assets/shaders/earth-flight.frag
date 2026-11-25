#version 100
precision highp float;

uniform float time;
uniform vec2 resolution;

// "Земля: політ" -- камера летить на сталій висоті вздовж звивистої долини з річкою,
// плавно закладаючи віражі. Обабіч -- альпійські хребти: ліс унизу, скелі на кручах,
// сніг на вершинах. Сонце низько над горами: схили до нього золоті, решта вже в тіні,
// над водою стелиться туман, у річці відбиваються гори, небо й Місяць.
// Рельєф -- raymarch висотного поля; долина вирізана вздовж траєкторії, тож камера ніколи
// не врізається в гору. Для пошуку перетину -- грубша версія рельєфу (менше октав),
// для освітлення -- повна, звідси й деталі без зайвої ціни. Пара до earth-hills.frag.
// CAM_OFFSET (SUPER+G) -- ривок уперед по маршруту.
#define CAM_OFFSET 0.0

#define WATER -1.05

float hash2(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }

float noise2(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash2(i), hash2(i + vec2(1.0, 0.0)), f.x),
               mix(hash2(i + vec2(0.0, 1.0)), hash2(i + vec2(1.0, 1.0)), f.x), f.y);
}

const mat2 ROT = mat2(0.8, -0.6, 0.6, 0.8);

// Середина долини (і маршрут камери) на відстані z
float pathX(float z) {
    return 7.0 * sin(z * 0.045) + 3.0 * sin(z * 0.017 + 1.3);
}

// Пагорби: перші октави м'які, далі гострі гребені. detail -- скільки октав додати зверху
float hills(vec2 p, int detail) {
    float h = 0.0;
    float a = 1.0;
    vec2 q = p * 0.11;
    for (int i = 0; i < 8; i++) {
        if (i >= 4 + detail) break;
        float n = noise2(q);
        h += a * (i < 2 ? n : 1.0 - abs(n * 2.0 - 1.0));
        q = ROT * q * 2.03;
        a *= 0.46;
    }
    return h * 3.4 - 1.2;
}

float terrainD(vec2 p, int detail) {
    float d = abs(p.x - pathX(p.y));
    float h = hills(p, detail);
    // далі від річки гори вищі й гостріші -- альпійські хребти
    float peaks = 1.0 - abs(noise2(p * 0.045 + 7.0) * 2.0 - 1.0);
    h += peaks * peaks * 3.2 * smoothstep(5.0, 16.0, d);
    // долина: дно трохи нижче води біля маршруту, схили піднімаються обабіч
    float floorH = -1.25 + 0.25 * smoothstep(0.6, 2.6, d) + 0.08 * noise2(p * 0.7);
    float valley = smoothstep(1.2, 7.5, d);
    return mix(floorH, max(h, floorH), valley);
}

float terrain(vec2 p) { return terrainD(p, 0); }

vec3 normalAt(vec2 p, float t) {
    float e = 0.01 + t * 0.002;
    int det = t < 12.0 ? 3 : (t < 30.0 ? 2 : 0); // далеко дрібні октави все одно не видно
    return normalize(vec3(terrainD(p - vec2(e, 0.0), det) - terrainD(p + vec2(e, 0.0), det), 2.0 * e,
                          terrainD(p - vec2(0.0, e), det) - terrainD(p + vec2(0.0, e), det)));
}

const vec3 SUN = vec3(-0.62, 0.13, 0.78);
const vec3 MOON = vec3(0.45, 0.30, 0.84);

// М'яка тінь від сонця: промінь до сонця, наскільки близько він пройшов повз рельєф
float sunShadow(vec3 p) {
    vec3 sd = normalize(SUN);
    float res = 1.0;
    float t = 0.08;
    for (int i = 0; i < 20; i++) {
        vec3 q = p + sd * t;
        float h = q.y - terrain(q.xz);
        res = min(res, 10.0 * h / t);
        t += clamp(h * 0.8, 0.1, 1.2);
        if (res < 0.0 || t > 18.0 || q.y > 7.0) break;
    }
    return clamp(res, 0.0, 1.0);
}

vec3 skyColor(vec3 rd, float z, bool stars) {
    vec3 sunDir = normalize(SUN);
    vec3 moonDir = normalize(MOON);
    float sunAmt = max(dot(rd, sunDir), 0.0);
    float horizon = 1.0 - max(rd.y, 0.0);
    vec3 col = mix(vec3(0.07, 0.10, 0.27), vec3(0.45, 0.42, 0.62), pow(horizon, 3.0));
    col = mix(col, vec3(1.0, 0.62, 0.38), pow(horizon, 12.0) * (0.4 + 0.6 * sunAmt));
    col += vec3(1.0, 0.55, 0.25) * pow(sunAmt, 24.0) * 0.6;
    col += vec3(1.0, 0.45, 0.25) * pow(sunAmt, 4.0) * 0.12 * horizon; // широке сяйво заходу

    if (stars) {
        vec2 sc = rd.xy / (rd.z + 1.2) * 260.0;
        vec2 cell = floor(sc);
        if (hash2(cell) > 0.988) {
            float d = length(fract(sc) - 0.5);
            col += vec3(0.85, 0.9, 1.0) * smoothstep(0.25, 0.0, d) * smoothstep(0.15, 0.45, rd.y)
                 * (0.6 + 0.4 * sin(time * 2.0 + hash2(cell + 1.0) * 40.0));
        }
    }

    // Місяць: куля з фазою, моря й дрібні кратери, нічний бік -- попеляве світло
    float mr = 0.085;
    vec3 mrt = normalize(cross(vec3(0.0, 1.0, 0.0), moonDir));
    vec3 mup = cross(moonDir, mrt);
    vec2 mp = vec2(dot(rd, mrt), dot(rd, mup)) / mr;
    float md = length(mp);
    float front = step(0.0, dot(rd, moonDir));
    col += vec3(0.8, 0.75, 0.9) * 0.16 * exp(-max(md - 1.0, 0.0) * 1.8) * front;
    if (md < 1.02 && front > 0.0) {
        vec3 n = vec3(mp, sqrt(max(1.0 - md * md, 0.0)));
        vec3 nw = normalize(n.x * mrt + n.y * mup - n.z * moonDir);
        vec3 moonLight = normalize(sunDir + vec3(0.3, 0.1, -1.4));
        float lit = smoothstep(-0.05, 0.25, dot(nw, moonLight));
        float maria = noise2(mp * 1.6 + 3.0) * 0.65 + noise2(mp * 4.5 + 1.0) * 0.35;
        vec3 surf = mix(vec3(0.93, 0.90, 0.86), vec3(0.66, 0.64, 0.68), smoothstep(0.44, 0.78, maria));
        vec2 cg = mp * 5.0;
        vec2 cc = floor(cg);
        if (hash2(cc + 2.0) > 0.72) {
            float cr = 0.08 + 0.18 * hash2(cc + 5.0);
            float cd = length(cg - cc - 0.5 - 0.3 * (vec2(hash2(cc + 7.0), hash2(cc + 9.0)) - 0.5)) / cr;
            surf *= 1.0 - 0.09 * smoothstep(1.0, 0.6, cd) + 0.05 * smoothstep(0.3, 0.0, abs(cd - 1.0));
        }
        surf *= 0.8 + 0.2 * n.z;
        vec3 moon = mix(col * 0.55 + surf * 0.05, surf * 0.9, lit);
        col = mix(col, moon, smoothstep(1.02, 0.98, md));
    }

    // Хмари: тонкий шар високо в небі, підсвічений знизу заходом
    if (rd.y > 0.0) {
        vec2 cp = rd.xz / rd.y * 3.0 + vec2(time * 0.03, z * 0.1);
        float c = noise2(cp * 0.5) * 0.6 + noise2(cp * 1.3) * 0.3 + noise2(cp * 3.1) * 0.1;
        c = smoothstep(0.52, 0.8, c) * smoothstep(0.0, 0.25, rd.y);
        vec3 cc = mix(vec3(0.42, 0.38, 0.56), vec3(1.0, 0.66, 0.50), pow(sunAmt, 2.0) * 0.8 + 0.2);
        col = mix(col, cc, c * 0.7);
    }
    return col;
}

// Колір схилу в точці p з нормаллю n (shadowed -- чи рахувати тінь від сонця)
vec3 shadeTerrain(vec3 p, vec3 n, bool shadowed) {
    vec3 sunDir = normalize(SUN);
    vec3 moonDir = normalize(MOON);
    float slope = n.y;
    float grass = smoothstep(0.62, 0.82, slope);
    // ліс -- смуга на пологих схилах між долиною й скелями, з кронами-горбиками
    float forestBand = smoothstep(-0.95, -0.6, p.y) * smoothstep(1.4, 0.7, p.y);
    float forest = smoothstep(0.35, 0.55, noise2(p.xz * 1.1)) * smoothstep(0.45, 0.62, slope) * forestBand;
    float crowns = noise2(p.xz * 9.0) * 0.6 + noise2(p.xz * 19.0) * 0.4;
    vec3 rock = mix(vec3(0.30, 0.28, 0.27), vec3(0.42, 0.38, 0.33), noise2(p.xz * 3.0 + p.y));
    rock *= 0.8 + 0.3 * noise2(vec2(p.x + p.z, p.y * 6.0) * 2.0); // шари породи
    vec3 alb = mix(rock, vec3(0.22, 0.38, 0.15) * (0.85 + 0.3 * noise2(p.xz * 9.0)), grass);
    alb = mix(alb, vec3(0.05, 0.14, 0.07) * (0.45 + 0.9 * crowns), forest);
    // сніг: вище певної висоти, лише там, де він втримається (не на стінах)
    float snowLine = 1.5 + 0.5 * noise2(p.xz * 0.6);
    float snow = smoothstep(snowLine, snowLine + 0.25, p.y) * smoothstep(0.45, 0.7, slope);
    alb = mix(alb, vec3(0.92, 0.94, 1.0), snow);
    // мокрий берег
    alb = mix(alb, vec3(0.12, 0.13, 0.10), smoothstep(WATER + 0.12, WATER, p.y));

    float dif = max(dot(n, sunDir), 0.0);
    float sh = (shadowed && dif > 0.0) ? sunShadow(p + n * 0.02) : 1.0;
    float moonL = max(dot(n, moonDir), 0.0);
    // вершини світяться золотом заходу, долина -- синє небесне світло
    vec3 sunLight = vec3(1.0, 0.58, 0.32) * dif * 1.7 * sh;
    vec3 skyLight = vec3(0.36, 0.39, 0.62) * (0.5 + 0.5 * n.y) * 1.0;
    float occl = 0.55 + 0.45 * smoothstep(-1.2, 0.6, p.y); // ущелини темніші
    vec3 light = sunLight + skyLight * occl + vec3(0.5, 0.5, 0.7) * moonL * 0.15;
    // сніг відбиває більше неба
    light += vec3(0.25, 0.28, 0.45) * snow * 0.6;
    return alb * light;
}

// Туман, що стелиться над водою: густіший унизу, аналітичний інтеграл уздовж променя
float valleyMist(vec3 ro, vec3 rd, float t) {
    float b = 1.6;
    float a = 0.075;
    float y0 = ro.y - WATER;
    float k = rd.y * b;
    float f = abs(k) < 1e-4 ? t : (1.0 - exp(-k * t)) / k;
    return clamp(a * exp(-y0 * b) * f, 0.0, 1.0);
}

void main() {
    vec2 uv = (gl_FragCoord.xy - 0.5 * resolution) / resolution.y;
    vec3 sunDir = normalize(SUN);

    // Камера: стала висота над річкою, дивиться туди, куди повертає долина
    float z = time * 0.55 + CAM_OFFSET * 25.0;
    vec3 ro = vec3(pathX(z), -0.15, z);
    vec3 ta = vec3(pathX(z + 5.0), -0.3, z + 5.0);
    vec3 fw = normalize(ta - ro);
    // крен у віраж: друга похідна маршруту
    float bank = (pathX(z + 3.0) - 2.0 * pathX(z) + pathX(z - 3.0)) * 0.18;
    vec3 upW = normalize(vec3(sin(bank), cos(bank), 0.0));
    vec3 rt = normalize(cross(upW, fw));
    vec3 up = cross(fw, rt);
    vec3 rd = normalize(fw + 0.9 * (uv.x * rt + (uv.y + 0.12) * up));

    vec3 col = skyColor(rd, z, true);
    float sunAmt = pow(max(dot(rd, sunDir), 0.0), 3.0);
    vec3 fogCol = mix(vec3(0.48, 0.47, 0.64), vec3(1.0, 0.64, 0.44), sunAmt);
    vec3 mistCol = mix(vec3(0.55, 0.56, 0.72), vec3(1.0, 0.72, 0.55), sunAmt);

    // Рельєф
    float t = 0.1;
    float hit = -1.0;
    bool escaped = false;
    float tPrev = t;
    for (int i = 0; i < 160; i++) {
        vec3 p = ro + rd * t;
        float d = p.y - terrain(p.xz);
        if (d < 0.0015 * t) { hit = t; break; }
        tPrev = t;
        // зблизька обережно (інакше сходинки на кручах), вдалині ширше -- там помилку не видно
        t += max(d * mix(0.45, 0.7, smoothstep(12.0, 45.0, t)), 0.008 + t * 0.003);
        // вище найвищої вершини і летить угору -- це небо, далі шукати марно
        if (t > 70.0 || (p.y > 7.0 && rd.y > 0.0)) { escaped = true; break; }
    }
    // Кроки скінчились, а промінь так і не втік у небо: він ковзає над самим схилом. Без цього
    // такі пологі промені показували туман на місці гори -- "дірку" під далекими хребтами.
    if (hit < 0.0 && !escaped) hit = t;
    // Уточнення: точка влучання лежить між останнім кроком над рельєфом і першим під ним.
    // Без цього на пологих берегах межа з водою йшла сходинками кроку.
    if (hit > 0.0 && tPrev < hit && hit < 25.0) { // далі сходинок не видно під туманом
        float a = tPrev;
        float b = hit;
        for (int i = 0; i < 4; i++) {
            float m = 0.5 * (a + b);
            vec3 q = ro + rd * m;
            if (q.y - terrain(q.xz) < 0.0) b = m; else a = m;
        }
        hit = b;
    }
    // Вода -- площина WATER, якщо до неї ближче, ніж до землі
    float tw = rd.y < 0.0 ? (WATER - ro.y) / rd.y : -1.0;
    bool water = tw > 0.0 && (hit < 0.0 || tw < hit);
    float dist = 70.0;

    if (water) {
        dist = tw;
        vec3 p = ro + rd * tw;
        vec2 w = p.xz * 2.0 + vec2(0.0, time * 0.4);
        vec3 n = normalize(vec3((noise2(w) - 0.5) * 0.08 + (noise2(w * 3.1) - 0.5) * 0.04, 1.0,
                                (noise2(w * 1.7 + 5.0) - 0.5) * 0.08));
        vec3 rr = reflect(rd, n);
        float fres = 0.25 + 0.75 * pow(1.0 - max(dot(-rd, n), 0.0), 4.0);
        vec3 refl = skyColor(rr, z, false) * 0.85;
        // гори у воді: грубий пошук перетину відбитого променя з рельєфом
        float tr = 0.05;
        // далеку воду й так ховає туман -- там гори у відбитті не шукаємо
        for (int i = 0; i < 28; i++) {
            if (tw > 28.0) break;
            vec3 q = p + rr * tr;
            float d = q.y - terrain(q.xz);
            if (d < 0.004 * tr) {
                vec3 qn = normalize(vec3(terrain(q.xz - vec2(0.05, 0.0)) - terrain(q.xz + vec2(0.05, 0.0)), 0.1, terrain(q.xz - vec2(0.0, 0.05)) - terrain(q.xz + vec2(0.0, 0.05))));
                refl = mix(shadeTerrain(q, qn, false) * 0.8, fogCol, 1.0 - exp(-(tr + tw) * 0.045));
                break;
            }
            tr += max(d * 0.7, 0.04 + tr * 0.03);
            if (tr > 40.0 || q.y > 7.0) break;
        }
        vec3 wc = mix(vec3(0.03, 0.06, 0.08), refl, fres);
        // відблиск сонця на брижах
        wc += vec3(1.0, 0.6, 0.35) * pow(max(dot(rr, sunDir), 0.0), 60.0) * 0.6;
        // берег: там, де дно майже на рівні води, вода м'яко переходить у мокрий ґрунт,
        // а по самій межі -- тонка світла смужка, як від прибою
        float gh = tw < 30.0 ? terrain(p.xz) : WATER - 1.0;
        float shore = smoothstep(WATER - 0.035, WATER - 0.002, gh);
        if (shore > 0.0) {
            vec3 sn = vec3(0.0, 1.0, 0.0); // біля води майже рівно, повна нормаль тут не варта своєї ціни
            wc = mix(wc, shadeTerrain(p, sn, false) * 0.75, shore);
            wc += vec3(0.6, 0.55, 0.6) * 0.12 * smoothstep(0.25, 0.0, abs(shore - 0.45)) * (0.7 + 0.3 * sin(time * 1.5 + p.z * 3.0));
        }
        float fog = 1.0 - exp(-tw * 0.045);
        col = mix(wc, fogCol, fog);
    } else if (hit > 0.0) {
        dist = hit;
        vec3 p = ro + rd * hit;
        vec3 n = normalAt(p.xz, hit);
        // повітряна перспектива: далеке синішає й світлішає
        float fog = 1.0 - exp(-hit * 0.045);
        col = mix(shadeTerrain(p, n, hit < 32.0), fogCol, fog);
    }

    // Зграя птахів: раз на ~40 с перелітає долину клином, махаючи крилами
    float bn = floor(time / 40.0);
    float bt = time - bn * 40.0;
    if (bt < 14.0 && hash2(vec2(bn, 3.0)) > 0.3) {
        float dirB = hash2(vec2(bn, 7.0)) < 0.5 ? -1.0 : 1.0;
        vec2 lead = vec2(dirB * mix(-1.1, 1.1, bt / 14.0), 0.18 + 0.12 * hash2(vec2(bn, 9.0)) + 0.02 * sin(bt * 0.7));
        for (int i = 0; i < 7; i++) {
            float fi = float(i);
            float row = floor((fi + 1.0) / 2.0);
            float side = mod(fi, 2.0) < 0.5 ? 1.0 : -1.0;
            vec2 bp = lead + vec2(-dirB * row * 0.035, side * row * 0.022) + 0.004 * vec2(sin(time * 1.3 + fi), cos(time * 1.1 + fi * 2.0));
            vec2 q = (uv - bp) / 0.012;
            float flap = sin(time * 9.0 + fi * 1.7) * 0.55;
            // птах -- дві дуги-крила
            float wing = abs(q.y - flap * abs(q.x) - 0.25 * q.x * q.x * sign(flap + 0.001)) ;
            float bird = smoothstep(0.28, 0.08, wing) * step(abs(q.x), 1.0);
            col = mix(col, vec3(0.08, 0.07, 0.12), bird * 0.85);
        }
    }

    // Туман над рікою: стелиться внизу, біля сонця теплий
    float mist = valleyMist(ro, rd, dist);
    mist *= 0.75 + 0.25 * noise2(vec2(rd.x * 6.0 + time * 0.05, rd.y * 20.0));
    col = mix(col, mistCol, mist);

    col = pow(col, vec3(0.92));
    vec2 vq = gl_FragCoord.xy / resolution.xy - 0.5;
    col *= 1.0 - 0.4 * dot(vq, vq);
    gl_FragColor = vec4(col, 1.0);
}
