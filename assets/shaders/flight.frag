#version 100
precision highp float;

uniform float time;
uniform vec2 resolution;
uniform float scene;

// "Політ над країнами": той самий політ долиною, що й earth-flight.frag, але кожен робочий
// стіл -- своя країна. Сцену обирає uniform scene (порядок -- як у списку столів ETEA):
//   0 Німеччина (долина Рейну: виноградники, замки, вогники сіл), 1 Канада (Скелясті гори:
//   тайга, бірюзова льодовикова вода), 2 Карпати (м'які гори, смереки, полонини), 3+ Альпи.
// Рельєф -- стилізація з характером місцевості, не справжня географія. Кожна країна -- лише
// набір чисел у setup() (форма гір, ліс, вода, сніг, особливості), решта спільна.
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

// ---- Параметри країни (заповнює setup) ----
float hillAmp; float hillSharp; float peakAmp; float peakFrom; float valleyW;
vec3 grassCol; vec3 forestCol; vec3 rockCol; vec3 waterCol;
float forestLo; float forestHi; float forestDens; float meadowTop; float snowLine; float mistAmt;
bool vineyards; bool castles; bool villages;
vec3 gRd; // напрям погляду -- для контурного світла
float gDist; // відстань до точки, яку зараз фарбуємо: дрібні візерунки вдалині згасають
float wallTo; float camY; float fogK; vec3 airTint; int treeSil; // висота камери, густина повітря, його відтінок, силуети дерев (0 нема, 1 ялини, 2 листяні)

void setup() {
    int s = int(scene + 0.5);
    // Альпи -- типові значення (такий самий вигляд, як earth-flight)
    hillAmp = 1.0; hillSharp = 1.0; peakAmp = 3.2; peakFrom = 5.0; valleyW = 1.0;
    grassCol = vec3(0.22, 0.38, 0.15); forestCol = vec3(0.05, 0.14, 0.07); rockCol = vec3(0.36, 0.33, 0.30);
    waterCol = vec3(0.03, 0.06, 0.08);
    forestLo = -0.95; forestHi = 1.8; forestDens = 0.6; meadowTop = 99.0; snowLine = 1.6; mistAmt = 0.075;
    vineyards = false; castles = false; villages = false;
    wallTo = 7.5; camY = -0.15; fogK = 0.045; airTint = vec3(1.0); treeSil = 0;
    if (s == 0) { // Німеччина: пологі пагорби над широкою рікою, виноградники, замки, села
        hillAmp = 0.95; hillSharp = 0.55; peakAmp = 0.0; valleyW = 1.7;
        grassCol = vec3(0.26, 0.38, 0.14); forestCol = vec3(0.10, 0.17, 0.07); rockCol = vec3(0.30, 0.29, 0.30);
        waterCol = vec3(0.04, 0.07, 0.07);
        forestLo = 0.9; forestHi = 9.0; forestDens = 0.7; snowLine = 99.0; mistAmt = 0.07;
        camY = -0.05; fogK = 0.055; airTint = vec3(1.08, 1.0, 0.86); treeSil = 2; wallTo = 3.6; // стрімкі береги ущелини
        vineyards = true; castles = true; villages = true;
    } else if (s == 1) { // Канада: високі гострі піки, суцільна тайга, бірюзова вода
        hillAmp = 1.15; hillSharp = 1.0; peakAmp = 4.6; peakFrom = 2.5; valleyW = 2.6;
        grassCol = vec3(0.18, 0.30, 0.14); forestCol = vec3(0.03, 0.10, 0.07); rockCol = vec3(0.34, 0.33, 0.33);
        waterCol = vec3(0.02, 0.17, 0.17);
        forestLo = -1.0; forestHi = 2.6; forestDens = 0.8; snowLine = 2.4;
        camY = 0.7; fogK = 0.022; airTint = vec3(0.82, 0.95, 1.15); treeSil = 1; mistAmt = 0.06;
        villages = false;
    } else if (s == 2) { // Карпати: м'які заокруглені гори, смереки, полонини нагорі, туман
        hillAmp = 0.9; hillSharp = 0.1; peakAmp = 1.2; peakFrom = 5.0; valleyW = 0.65;
        grassCol = vec3(0.32, 0.42, 0.17); forestCol = vec3(0.04, 0.12, 0.07); rockCol = vec3(0.33, 0.31, 0.28);
        waterCol = vec3(0.04, 0.07, 0.07);
        forestLo = -0.95; forestHi = 2.0; forestDens = 0.45; meadowTop = 0.7;
        camY = -0.4; fogK = 0.04; airTint = vec3(0.95, 1.0, 1.05); treeSil = 1; snowLine = 99.0; mistAmt = 0.17;
        villages = true;
    }
}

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
        h += a * (i < 2 ? n : mix(n, 1.0 - abs(n * 2.0 - 1.0), hillSharp));
        q = ROT * q * 2.03;
        a *= 0.46;
    }
    return h * 3.4 - 1.2;
}

// Замок на пагорбі над рікою (Рейн): донжон із конусом даху, стіна й кутова вежа.
// Один на ~30 одиниць маршруту, на випадковому березі. Додається до висоти рельєфу.
// Центр найближчого замку вздовж маршруту (z -- ділянка), w = 0, якщо на цій ділянці замку немає
vec3 castleNear(float z) {
    float cz = floor(z / 30.0);
    if (hash2(vec2(cz, 4.0)) < 0.2) return vec3(0.0);
    float side = hash2(vec2(cz, 8.0)) < 0.5 ? -1.0 : 1.0;
    return vec3(pathX(cz * 30.0 + 15.0) + side * valleyW * (2.9 + hash2(vec2(cz, 2.0)) * 0.6), cz * 30.0 + 15.0, 1.0);
}

float castleAt(vec2 p, out vec2 c) {
    c = vec2(0.0);
    float cz = floor(p.y / 30.0);
    if (hash2(vec2(cz, 4.0)) < 0.2) return 0.0;
    float side = hash2(vec2(cz, 8.0)) < 0.5 ? -1.0 : 1.0;
    c = vec2(pathX(cz * 30.0 + 15.0) + side * valleyW * (2.9 + hash2(vec2(cz, 2.0)) * 0.6), cz * 30.0 + 15.0);
    vec2 q = (p - c) / 2.6; // масштаб замку
    if (dot(q, q) > 1.0) return 0.0;
    float h = 0.0;
    float r = length(q);
    h = max(h, step(r, 0.13) * (0.62 + 0.22 * max(0.0, 1.0 - r / 0.13)));        // донжон + дах
    vec2 b = abs(q - vec2(0.0, 0.22));
    h = max(h, step(b.x, 0.28) * step(b.y, 0.12) * 0.3);                          // житловий корпус
    h = max(h, step(length(q - vec2(0.26, 0.34)), 0.07) * (0.45 + 0.12 * max(0.0, 1.0 - length(q - vec2(0.26, 0.34)) / 0.07)));
    return h * 2.3;
}

// Яри й балки: вузькі борозни, що збігають схилами до ріки (вздовж x, вузькі по z).
// Ріжуть рельєф лише для освітлення (detail >= 2), тож нічого не коштують пошуку перетину.
float gullies(vec2 p) {
    float w = noise2(p * 0.3) * 2.0;
    float g = 1.0 - abs(noise2(vec2(p.x * 0.35 + w, p.y * 2.4)) * 2.0 - 1.0);
    float g2 = 1.0 - abs(noise2(vec2(p.x * 0.8 - w, p.y * 5.5 + 3.0)) * 2.0 - 1.0);
    return g * g * g * 0.7 + g2 * g2 * g2 * 0.3;
}

// Гори й долина без дерев і замків: потрібні, щоб поставити замок на рівну основу
float baseShape(vec2 p, int detail, out float d) {
    d = abs(p.x - pathX(p.y)) / valleyW;
    float h = (hills(p, detail) + 1.2) * hillAmp - 1.2;
    // далі від річки гори вищі й гостріші -- хребти
    if (peakAmp > 0.0) {
        float peaks = 1.0 - abs(noise2(p * 0.045 + 7.0) * 2.0 - 1.0);
        h += peaks * peaks * peakAmp * smoothstep(peakFrom, peakFrom + 11.0, d);
    }
    return h;
}

float valleyCut(vec2 p, float h, float d) {
    // долина: дно трохи нижче води біля маршруту, схили піднімаються обабіч
    float floorH = -1.25 + 0.25 * smoothstep(0.6, 2.6, d) + 0.08 * noise2(p * 0.7);
    float valley = smoothstep(1.2, wallTo, d);
    return mix(floorH, max(h, floorH), valley);
}

float terrainD(vec2 p, int detail) {
    float d;
    float h = baseShape(p, detail, d);
    vec2 cc;
    float cs = castles ? castleAt(p, cc) : 0.0;
    float nearCastle = castles ? step(length(p - cc), 2.8) * step(0.001, dot(cc, cc)) : 0.0;
    // силуети дерев: конуси-ялини або круглі крони, що стирчать над гребенями (не на замку)
    if (treeSil > 0 && nearCastle < 0.5) {
        float band = smoothstep(forestLo, forestLo + 0.35, h) * smoothstep(forestHi, forestHi - 0.5, h) * smoothstep(1.6, 3.0, d) * step(d, 14.0);
        if (band > 0.0) {
            float fm = smoothstep(0.55 - forestDens * 0.4, 0.75 - forestDens * 0.4, noise2(p * 1.1));
            if (fm > 0.0) { // на галявинах дерев немає -- і рахувати нічого
            vec2 tg = p * 2.1;
            vec2 tc = floor(tg);
            vec2 tf = fract(tg) - 0.5 - 0.35 * (vec2(hash2(tc + 1.3), hash2(tc + 4.1)) - 0.5);
            float r = length(tf) / 0.42;
            float tree = treeSil == 1 ? max(0.0, 1.0 - r) * 0.34 : sqrt(max(0.0, 1.0 - r * r)) * 0.16;
            h += tree * (0.7 + 0.6 * hash2(tc + 9.0)) * fm * band;
            }
        }
    }
    // крони дерев: дрібні горбики лише зовсім зблизька (detail 3), інакше вдалині "кишить"
    if (detail >= 3 && nearCastle < 0.5) {
        float band = smoothstep(forestLo, forestLo + 0.35, h) * smoothstep(forestHi, forestHi - 0.7, h);
        float fm = smoothstep(0.55 - forestDens * 0.4, 0.75 - forestDens * 0.4, noise2(p * 1.1)) * band;
        h += fm * noise2(p * 9.0) * 0.05;
    }
    // яри лише на схилах долини, не на дні й не на замку
    if (detail >= 2 && nearCastle < 0.5) h -= gullies(p) * 0.22 * smoothstep(1.6, 3.5, d) * smoothstep(-0.8, 0.2, h);
    h = valleyCut(p, h, d);
    // замок стоїть на рівній основі: висота від землі в його центрі, а не від схилу під кожною точкою
    if (cs > 0.0) {
        float dc;
        float base = valleyCut(cc, baseShape(cc, 0, dc), dc);
        h = max(h, base + cs);
    }
    return h;
}

float terrain(vec2 p) { return terrainD(p, 0); }

vec3 normalAt(vec2 p, float t) {
    float e = 0.01 + t * 0.002;
    int det = t < 12.0 ? 3 : (t < 30.0 ? 2 : 0); // далеко дрібні октави все одно не видно
    // три виміри висоти замість чотирьох (різниця вперед): помітно дешевше, на око те саме
    float h0 = terrainD(p, det);
    return normalize(vec3(h0 - terrainD(p + vec2(e, 0.0), det), e, h0 - terrainD(p + vec2(0.0, e), det)));
}

const vec3 SUN = vec3(-0.62, 0.13, 0.78);
const vec3 MOON = vec3(0.22, 0.52, 0.82); // вище над гребенями, щоб не сідав на гори й замки

// М'яка тінь від сонця: промінь до сонця, наскільки близько він пройшов повз рельєф
float sunShadow(vec3 p) {
    vec3 sd = normalize(SUN);
    float res = 1.0;
    float t = 0.08;
    for (int i = 0; i < 14; i++) {
        vec3 q = p + sd * t;
        float h = q.y - terrain(q.xz);
        res = min(res, 10.0 * h / t);
        t += clamp(h * 0.9, 0.12, 1.5);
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
    float mr = 0.062;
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
    float forestBand = smoothstep(forestLo, forestLo + 0.35, p.y) * smoothstep(forestHi, forestHi - 0.7, p.y);
    float forest = smoothstep(0.55 - forestDens * 0.4, 0.75 - forestDens * 0.4, noise2(p.xz * 1.1)) * smoothstep(0.3, 0.45, slope) * forestBand;
    // дрібні візерунки -- в координатах уздовж схилу: накладені згори, на кручі вони тягнуться в риски
    // дрібні візерунки на кручах -- у координатах (вздовж ріки, висота), на пологому -- згори (xz).
    // Змішуємо вже готові візерунки, а не координати: вага залежить від нахилу, а він тремтить
    vec2 spA = p.xz;
    vec2 spB = vec2(p.z, p.y * 1.3);
    float wA = smoothstep(0.6, 0.85, slope);
    float fine = smoothstep(25.0, 8.0, gDist); // найдрібніша октава лише зблизька, інакше зерно
    float crA = noise2(spA * 9.0) * (0.6 + 0.4 * (1.0 - fine)) + noise2(spA * 19.0) * 0.4 * fine;
    float crB = noise2(spB * 9.0) * (0.6 + 0.4 * (1.0 - fine)) + noise2(spB * 19.0) * 0.4 * fine;
    float crowns = mix(crB, crA, wA);
    vec3 rock = mix(rockCol * 0.85, rockCol * 1.15, noise2(p.xz * 3.0 + p.y));
    rock *= 0.8 + 0.3 * noise2(vec2(p.x + p.z, p.y * 6.0) * 2.0); // шари породи
    vec3 alb = mix(rock, grassCol * (0.85 + 0.3 * mix(noise2(spB * 5.0), noise2(spA * 5.0), wA)), grass);
    // полонини: над лісом -- світлі луки (Карпати)
    alb = mix(alb, mix(grassCol, vec3(0.55, 0.55, 0.25), 0.35) * (0.9 + 0.2 * noise2(p.xz * 4.0)), smoothstep(meadowTop - 0.1, meadowTop + 0.2, p.y) * smoothstep(0.5, 0.7, slope));
    // виноградники: ряди вздовж горизонталей на сонячних схилах (Рейн)
    if (vineyards) {
        vec3 sd0 = normalize(SUN);
        float sunny = smoothstep(0.0, 0.25, dot(normalize(n.xz + 1e-4), normalize(sd0.xz)));
        float vband = smoothstep(-0.85, -0.6, p.y) * smoothstep(1.6, 1.1, p.y) * smoothstep(0.35, 0.5, slope) * smoothstep(0.97, 0.88, slope);
        float vmask = vband * max(sunny, 0.5) * smoothstep(0.3, 0.45, noise2(p.xz * 0.6 + 3.0));
        float rows = 0.5 + 0.5 * sin(p.y * 26.0 + noise2(p.xz * 2.0) * 1.5);
        rows = mix(0.5, rows, smoothstep(40.0, 18.0, gDist)); // ряди вдалині зливаються в один тон
        vec3 vine = mix(vec3(0.30, 0.30, 0.16), vec3(0.27, 0.44, 0.13), smoothstep(0.3, 0.7, rows));
        alb = mix(alb, vine, vmask);
        grass *= 1.0 - vmask;
    }
    // окремі крони: кожна клітинка -- дерево з освітленим і тіньовим боком, між ними темні проміжки
    vec2 tc = p.xz * 6.0; // окремі крони лише на пологому (на кручах near = 0), тож координати згори
    vec2 ci = floor(tc);
    vec2 tf = fract(tc) - 0.5 - 0.3 * (vec2(hash2(ci), hash2(ci + 7.0)) - 0.5);
    float tr = length(tf);
    float crown = smoothstep(0.48, 0.05, tr);
    float litSide = clamp(dot(normalize(tf + 1e-4), normalize(-normalize(SUN).xz + 1e-4)) * 0.5 + 0.5, 0.0, 1.0);
    // далі за ~40 крони -- рівний тон, без мерехтіння; на кручах візерунок, накладений згори,
    // розтягується в риски, тож там теж рівний тон (силуети дерев на гребенях лишаються)
    float near = smoothstep(38.0, 14.0, gDist) * smoothstep(0.72, 0.9, slope);
    vec3 tree = forestCol * mix(0.75 + 0.1 * crowns, 0.25 + 1.3 * crown * (0.55 + 0.45 * litSide) + 0.25 * crowns, near);
    alb = mix(alb, tree, forest);
    // на кручах крізь рослинність проступає скеля
    alb = mix(alb, rock, smoothstep(0.62, 0.42, slope) * (0.35 + 0.4 * noise2(p.xz * 2.5)));
    // сніг: вище певної висоти, лише там, де він втримається (не на стінах)
    float snowH = snowLine + 0.5 * noise2(p.xz * 0.6);
    float snow = smoothstep(snowH, snowH + 0.25, p.y) * smoothstep(0.45, 0.7, slope);
    alb = mix(alb, vec3(0.92, 0.94, 1.0), snow);
    // замок: світлий камінь і темні дахи
    if (castles) {
        vec2 cc;
        float ch = castleAt(p.xz, cc);
        if (ch > 0.0) {
            float dc;
            float base = valleyCut(cc, baseShape(cc, 0, dc), dc);
            float above = p.y - base;
            if (above > 0.03) {
                vec3 stone = vec3(0.66, 0.60, 0.52) * (0.85 + 0.15 * noise2(vec2(p.x + p.z, p.y) * 14.0));
                alb = mix(stone, vec3(0.30, 0.12, 0.10), step(1.40, above)); // дах вежі
                grass = 0.0;
            }
        }
    }
    // мокрий берег
    alb = mix(alb, vec3(0.12, 0.13, 0.10), smoothstep(WATER + 0.12, WATER, p.y));

    float dif = max(dot(n, sunDir), 0.0);
    float sh = (shadowed && dif > 0.0) ? sunShadow(p + n * 0.02) : 1.0;
    float moonL = max(dot(n, moonDir), 0.0);
    // вершини світяться золотом заходу, долина -- синє небесне світло
    vec3 sunLight = vec3(1.0, 0.58, 0.32) * dif * 1.7 * sh;
    vec3 skyLight = vec3(0.36, 0.39, 0.62) * (0.5 + 0.5 * n.y) * 1.0;
    float occl = 0.55 + 0.45 * smoothstep(-1.2, 0.6, p.y); // ущелини темніші
    // затінення заглибин: дно яру й западини, де сусідні схили вищі за точку, отримують менше неба
    float gl = gDist < 30.0 ? gullies(p.xz) : 0.0;
    float cav = 1.0;
    if (gDist < 25.0) {
        float hx = 0.5 * (terrain(p.xz + vec2(0.7, 0.0)) + terrain(p.xz - vec2(0.7, 0.0)));
        cav = clamp(1.0 - (hx - p.y) * 0.9, 0.45, 1.0);
    }
    cav *= 1.0 - gl * 0.45 * smoothstep(-0.8, 0.2, p.y);
    // контурне світло: коли дивишся в бік сонця, краї схилів спалахують
    float rim = pow(1.0 - max(dot(n, -gRd), 0.0), 4.0) * smoothstep(-0.1, 0.5, dot(gRd, sunDir)) * sh;
    vec3 light = sunLight * (0.75 + 0.25 * cav) + skyLight * occl * cav + vec3(0.5, 0.5, 0.7) * moonL * 0.15
               + vec3(1.0, 0.62, 0.38) * rim * 0.9;
    // сніг відбиває більше неба
    light += vec3(0.25, 0.28, 0.45) * snow * 0.6;
    return alb * light;
}

// Туман, що стелиться над водою: густіший унизу, аналітичний інтеграл уздовж променя
float valleyMist(vec3 ro, vec3 rd, float t) {
    float b = 1.6;
    float a = mistAmt;
    float y0 = ro.y - WATER;
    float k = rd.y * b;
    float f = abs(k) < 1e-4 ? t : (1.0 - exp(-k * t)) / k;
    return clamp(a * exp(-y0 * b) * f, 0.0, 1.0);
}

void main() {
    setup();
    gDist = 0.0;
    vec2 uv = (gl_FragCoord.xy - 0.5 * resolution) / resolution.y;
    vec3 sunDir = normalize(SUN);

    // Камера: стала висота над річкою, дивиться туди, куди повертає долина
    float z = time * 0.55 + CAM_OFFSET * 25.0;
    vec3 ro = vec3(pathX(z), camY, z);
    vec3 ta = vec3(pathX(z + 5.0), camY - 0.15 - max(camY, 0.0) * 0.12, z + 5.0);
    vec3 fw = normalize(ta - ro);
    // крен у віраж: друга похідна маршруту
    float bank = (pathX(z + 3.0) - 2.0 * pathX(z) + pathX(z - 3.0)) * 0.18;
    vec3 upW = normalize(vec3(sin(bank), cos(bank), 0.0));
    vec3 rt = normalize(cross(upW, fw));
    vec3 up = cross(fw, rt);
    vec3 rd = normalize(fw + 0.9 * (uv.x * rt + (uv.y + 0.12) * up));

    gRd = rd;
    vec3 col = skyColor(rd, z, true);
    float sunAmt = pow(max(dot(rd, sunDir), 0.0), 3.0);
    vec3 fogCol = mix(vec3(0.48, 0.47, 0.64), vec3(1.0, 0.64, 0.44), sunAmt) * airTint;
    vec3 mistCol = mix(vec3(0.55, 0.56, 0.72), vec3(1.0, 0.72, 0.55), sunAmt);

    // Рельєф
    float t = 0.1;
    float hit = -1.0;
    bool escaped = false;
    float tPrev = t;
    for (int i = 0; i < 260; i++) { // запас кроків для дрібного кроку біля замків; решта променів зупиняється раніше
        vec3 p = ro + rd * t;
        float d = p.y - terrain(p.xz);
        if (d < 0.0015 * t) { hit = t; break; }
        tPrev = t;
        // зблизька обережно (інакше сходинки на кручах), вдалині ширше -- там помилку не видно
        float stp = max(d * mix(0.45, 0.7, smoothstep(12.0, 45.0, t)), 0.008 + t * 0.003);
        // біля замку стіни вертикальні: великий крок проскакує крізь вежу, тож тут крок дрібний
        if (castles) {
            vec3 cn = castleNear(p.z);
            // лише промені, що йдуть низько, на висоті вежі: небо поруч не має витрачати кроки
            if (cn.z > 0.5 && d < 2.6 && length(p.xz - cn.xy) < 3.6) stp = min(stp, 0.03 + t * 0.0015);
        }
        t += stp;
        // вище найвищої вершини і летить угору -- це небо, далі шукати марно
        if (t > 70.0 || (p.y > 7.0 && rd.y > 0.0)) { escaped = true; break; }
    }
    // Кроки скінчились, а промінь так і не втік у небо: він ковзає над самим схилом. Без цього
    // такі пологі промені показували туман на місці гори -- "дірку" під далекими хребтами.
    if (hit < 0.0 && !escaped) hit = t;
    // Уточнення: точка влучання лежить між останнім кроком над рельєфом і першим під ним.
    // Без цього на пологих берегах межа з водою йшла сходинками кроку.
    if (hit > 0.0 && tPrev < hit) { // і вдалині: інакше край снігового хребта на небі йде сходинками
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
                gDist = tr + tw;
                refl = mix(shadeTerrain(q, qn, false) * 0.8, fogCol, 1.0 - exp(-(tr + tw) * 0.045));
                break;
            }
            tr += max(d * 0.7, 0.04 + tr * 0.03);
            if (tr > 40.0 || q.y > 7.0) break;
        }
        vec3 wc = mix(waterCol, refl, fres);
        // відблиск сонця на брижах
        wc += vec3(1.0, 0.6, 0.35) * pow(max(dot(rr, sunDir), 0.0), 60.0) * 0.6;
        // берег: там, де дно майже на рівні води, вода м'яко переходить у мокрий ґрунт,
        // а по самій межі -- тонка світла смужка, як від прибою
        float gh = tw < 30.0 ? terrain(p.xz) : WATER - 1.0;
        float shore = smoothstep(WATER - 0.035, WATER - 0.002, gh);
        if (shore > 0.0) {
            vec3 sn = vec3(0.0, 1.0, 0.0); // біля води майже рівно, повна нормаль тут не варта своєї ціни
            gDist = tw;
            wc = mix(wc, shadeTerrain(p, sn, false) * 0.75, shore);
            wc += vec3(0.6, 0.55, 0.6) * 0.12 * smoothstep(0.25, 0.0, abs(shore - 0.45)) * (0.7 + 0.3 * sin(time * 1.5 + p.z * 3.0));
        }
        float fog = 1.0 - exp(-tw * fogK);
        col = mix(wc, fogCol, fog);
    } else if (hit > 0.0) {
        dist = hit;
        vec3 p = ro + rd * hit;
        vec3 n = normalAt(p.xz, hit);
        // повітряна перспектива: далеке синішає й світлішає
        float fog = 1.0 - exp(-hit * fogK);
        gDist = hit;
        // повітря густіше внизу: підніжжя тонуть в імлі, вершини чисті -- так плани розходяться
        fog = 1.0 - exp(-hit * fogK * (0.45 + 0.9 * exp(-max(p.y - WATER, 0.0) * 0.55)));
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

    // Вогники сіл на дні долини: теплі точки біля берега, ввечері вже світяться
    if (villages && hit > 0.0 && !water && hit < 40.0) {
        vec3 p = ro + rd * hit;
        float dv = abs(p.x - pathX(p.z));
        vec2 cell = floor(p.xz * vec2(2.5, 2.5));
        float hv = hash2(cell + 17.0);
        float near = smoothstep(1.4, 1.8, dv) * smoothstep(3.6, 2.6, dv) * step(p.y, -0.7);
        float cluster = smoothstep(0.55, 0.75, noise2(p.xz * 0.15 + 9.0));
        if (hv > 0.82) {
            vec2 lp = (cell + 0.5 + 0.3 * (vec2(hash2(cell + 3.0), hash2(cell + 5.0)) - 0.5)) / 2.5;
            float dl = length(p.xz - lp);
            float glow = smoothstep(0.035 + hit * 0.0012, 0.0, dl) * near * cluster;
            col += vec3(1.0, 0.72, 0.38) * glow * (0.8 + 0.2 * sin(time * 0.7 + hv * 30.0)) * exp(-hit * 0.03);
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
