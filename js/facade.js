// GLSL port of src/atlas/material.py (daytime): tile choice, repeat, wall tint and the rooms behind shop glass.
import * as THREE from 'three';

const STYLES_WIDE = 256;                       // style rows per texture line, 3 texels each

function texture(image) {
  const t = new THREE.Texture(image);
  t.flipY = false;                             // already flipped when decoded
  t.premultiplyAlpha = false;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
}

function styleTexture(rows) {
  const count = rows.length / 10, height = Math.ceil(count / STYLES_WIDE);
  const data = new Float32Array(STYLES_WIDE * 3 * height * 4);
  for (let i = 0; i < count; i++) data.set(rows.subarray(i * 10, i * 10 + 10), i * 12);
  const t = new THREE.DataTexture(data, STYLES_WIDE * 3, height, THREE.RGBAFormat, THREE.FloatType);
  t.needsUpdate = true;
  return t;
}

export function facadeMaterial({ atlas, rooms, styles, layout: L }) {
  const material = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, metalness: 0, flatShading: true });
  const f = v => Number(v).toFixed(4);
  const byTrade = L.tradeRooms.map((name, k) => `if (trade == ${k}) return ${f(L.rooms.indexOf(name))};`).join('\n');
  material.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, {
      uAtlas: { value: texture(atlas) }, uRooms: { value: texture(rooms) }, uStyles: { value: styleTexture(styles) },
      uRoomSize: { value: new THREE.Vector2(rooms.width, rooms.height) },
    });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
        attribute vec2 cell; attribute float style; uniform highp sampler2D uStyles;
        varying vec2 vCell; varying vec3 vWorld;
        flat varying vec4 vStyleA, vStyleB; flat varying vec2 vToneB;`)
      .replace('#include <project_vertex>', `#include <project_vertex>
        int row = int(style + 0.5);
        ivec2 at = ivec2((row % ${STYLES_WIDE}) * 3, row / ${STYLES_WIDE});
        vStyleA = texelFetch(uStyles, at, 0);                       // bays, floors, upper, ground
        vStyleB = texelFetch(uStyles, at + ivec2(1, 0), 0);         // special, plain, tone r, tone g
        vToneB = texelFetch(uStyles, at + ivec2(2, 0), 0).xy;       // tone b, a
        vCell = cell;
        vec4 world = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          world = instanceMatrix * world;
        #endif
        vWorld = (modelMatrix * world).xyz;`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform sampler2D uAtlas, uRooms; uniform vec2 uRoomSize;
        varying vec2 vCell; varying vec3 vWorld;
        flat varying vec4 vStyleA, vStyleB; flat varying vec2 vToneB;
        float tradeRoom(int trade) { ${byTrade} return 0.0; }
        vec4 room(float column, float which, vec2 st) {
          st = clamp(st, 0.0, 1.0);
          float au = (column * ${f(L.roomSlot)} + ${f(L.roomPad)} + st.x * ${f(L.roomTile - 1)}) / uRoomSize.x;
          float down = which * ${f(L.roomSlot)} + ${f(L.roomPad)} + (1.0 - st.y) * ${f(L.roomTile - 1)};
          return textureLod(uRooms, vec2(au, 1.0 - down / uRoomSize.y), 0.0);
        }
        float reach(float pos, float stepv, float size) { return (stepv > 0.0 ? size - pos : pos) / max(abs(stepv), 1e-4); }`)
      .replace('#include <map_fragment>', `
        float bays = vStyleA.x, floors = vStyleA.y, upper = vStyleA.z, ground = vStyleA.w;
        float special = vStyleB.x, plain = vStyleB.y;
        vec3 tone = vec3(vStyleB.z, vStyleB.w, vToneB.x);
        float u = vCell.x, v = vCell.y;
        bool inside = u > 0.0 && u < bays && v > 0.0 && v < floors;
        bool isSpecial = abs(floor(u) - floor(bays / 2.0)) < 0.1 && special > -0.5;
        float tile = v < 1.0 ? (isSpecial ? special : ground) : upper;
        if (!inside) tile = plain;
        tile = floor(tile + 0.5);
        float tileRow = floor((tile + 0.5) / ${f(L.cols)}), tileCol = tile - tileRow * ${f(L.cols)};
        vec2 size = vec2(${f(L.atlas[0])}, ${f(L.atlas[1])});
        vec2 px = vec2(tileCol * ${f(L.slotW)} + ${f(L.pad)} + fract(u) * ${f(L.tileW)},
                       tileRow * ${f(L.slotH)} + ${f(L.pad)} + (1.0 - fract(v)) * ${f(L.tileH)});
        vec2 auv = vec2(px.x / size.x, 1.0 - px.y / size.y);
        vec2 per = vec2(${f(L.tileW)}, ${f(L.tileH)}) / size;           // derivatives from the unbroken uv: no seams
        vec3 tex = textureGrad(uAtlas, auv, dFdx(vCell) * per, dFdy(vCell) * per).rgb;
        float alpha = texelFetch(uAtlas, ivec2(floor(auv * size)), 0).a;
        bool isWindow = abs(alpha - ${f(L.codes.window / 255)}) < 0.06;
        bool isWall = alpha > 0.75, isLamp = abs(alpha - ${f(L.codes.lamp / 255)}) < 0.06;
        vec3 seen = vec3(0.0);
        if (isWindow) {
          vec3 n = normalize(cross(dFdx(vWorld), dFdy(vWorld)));
          vec3 toEye = normalize(cameraPosition - vWorld);
          float dx = -dot(toEye, cross(vec3(0.0, 1.0, 0.0), n)), dy = -toEye.y;
          float dd = max(abs(dot(toEye, n)), 0.02);
          float x = fract(u) * ${f(L.roomW)}, y = fract(v) * ${f(L.roomH)};
          float kBack = ${f(L.depth)} / dd, kSide = reach(x, dx, ${f(L.roomW)}), kLevel = reach(y, dy, ${f(L.roomH)});
          float k = min(kBack, min(kSide, kLevel));
          float hx = x + dx * k, hy = y + dy * k, hd = dd * k;
          bool back = kBack < min(kSide, kLevel) + 1e-5, side = !back && kSide < kLevel;
          float part = back ? ${f(L.parts.indexOf('back'))} : side ? ${f(L.parts.indexOf('side'))}
                     : dy > 0.0 ? ${f(L.parts.indexOf('ceiling'))} : ${f(L.parts.indexOf('floor'))};
          vec2 st = vec2(side ? hd / ${f(L.depth)} : hx / ${f(L.roomW)},
                         back || side ? hy / ${f(L.roomH)} : hd / ${f(L.depth)});
          int trade = int(floor((special - ${f(L.signBase)} + 0.5) / ${f(L.signsPerTrade)}));
          float which = special > ${f(L.signBase - 0.5)} ? tradeRoom(trade) : mod(floor(ground + 0.5), ${f(L.rooms.length)});
          seen = room(part, which, st).rgb;
          float kLayer = ${f(L.layer)} / dd;
          vec2 ls = vec2((x + dx * kLayer) / ${f(L.roomW)}, (y + dy * kLayer) / ${f(L.roomH)});
          vec4 furniture = room(${f(L.parts.indexOf('layer'))}, which, ls);
          if (all(lessThan(abs(ls - 0.5), vec2(0.5))) && furniture.a > 0.5) seen = furniture.rgb;
        }
        diffuseColor.rgb = isWindow ? seen * vec3(0.35, 0.37, 0.4) : (isWall || isLamp) ? tex * tone : tex;`)
      .replace('#include <roughnessmap_fragment>', `float roughnessFactor = isWindow ? 0.06 : 0.18 + (isWall ? 0.65 : 0.0);`)
      .replace('#include <emissivemap_fragment>', `if (isWindow) totalEmissiveRadiance = seen * 0.45;`);
  };
  return material;
}
