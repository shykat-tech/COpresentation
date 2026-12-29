/**
 * More scenes for ImmersiveBackdrop.tsx (same rules: `vec3 scene(vec2 uv, float t)`, its uniforms and noise helpers).
 * The bright part sits to the right or low on the slide, so a title at the left stays readable. On light pages adding
 * light shows nothing: there the scenes tint with uColA, draw with the deep uColB and use white for the sheen.
 */
export const MORE_SCENES = {
  // Horizon: the edge of a planet with the sun about to rise behind it. uNoise = how thick the air is.
  horizon: /* glsl */ `
    vec3 scene(vec2 uv, float t) {
      float L = pageLight();
      vec2 p = (uv - 0.5) * vec2(uRes.x / uRes.y, 1.0) + uMouse * 0.04;
      vec2 c = vec2(0.22, -1.72);
      float R = 1.5;
      vec2 v = p - c;
      float d = length(v) - R;                                  // above the ground: positive
      float ang = atan(v.x, v.y);
      float sun = 0.1 + 0.1 * sin(t * 0.06) + uMouse.x * 0.2;   // where the sun sits along the edge
      float near = exp(-pow((ang - sun) * 2.6, 2.0));
      float core = exp(-pow((ang - sun) * 8.0, 2.0));
      float air = 0.6 + uNoise * 1.1;
      float up = max(d, 0.0);
      // Sky: thin bright air at the edge, a wide soft glow above the sun.
      float wisps = fbm(vec2(ang * 5.0 - t * 0.02, d * 7.0 - t * 0.015));
      float glow = exp(-up * 9.0 / air) * (0.2 + 0.8 * near);
      float wide = exp(-up * 3.0 / air) * near * (0.55 + 0.7 * wisps);
      vec3 sky = mix(uBg, uColA, clamp(wide * 0.75 + glow * 0.5, 0.0, 1.0) * uIntensity);
      sky = mix(sky, uColB, clamp(glow * glow, 0.0, 1.0) * mix(0.75, 0.35, L) * uIntensity);
      // Rays fanning out from the sun.
      float fan = noise(vec2((ang - sun) * 34.0 / (1.0 + up * 3.0), t * 0.12));
      sky = mix(sky, mix(uColB, vec3(1.0), L), smoothstep(0.55, 1.0, fan) * exp(-up * 5.0) * core * 0.4 * uIntensity);
      // Ground: night side with a little relief that catches the light close to the edge.
      float relief = fbm(v * 7.0 + vec2(t * 0.012, 0.0));
      float lit = exp(d * 13.0) * near;
      vec3 night = mix(uBg * 0.45, mix(uBg, uColA, 0.35), L);
      vec3 ground = mix(night, uColA, clamp(lit * (0.35 + relief), 0.0, 1.0) * 0.8 * uIntensity);
      ground = mix(ground, vec3(1.0), L * smoothstep(-0.02, -0.5, d) * 0.55);
      float px = 1.5 / uRes.y;
      vec3 col = mix(ground, sky, smoothstep(-px, px, d));
      // The lit edge itself, white hot at the sun.
      float line = exp(-abs(d) * 230.0) * (0.18 + 0.82 * near);
      col = mix(col, mix(uColB, vec3(1.0), core * (1.0 - L)), clamp(line, 0.0, 1.0) * (0.35 + 0.65 * uIntensity));
      col += (1.0 - L) * uColB * exp(-abs(d) * 26.0) * core * 0.5 * uIntensity;
      return col;
    }`,

  // Ribbed glass: colored light moving behind a sheet of fluted glass. uNoise = how strongly the glass bends it.
  reeded: /* glsl */ `
    vec3 scene(vec2 uv, float t) {
      float L = pageLight();
      vec2 p = (uv - 0.5) * vec2(uRes.x / uRes.y, 1.0);
      float g = p.x * 13.0;
      float rib = floor(g);
      float f = fract(g) * 2.0 - 1.0;                           // -1…1 across one rib
      // Each rib is a lens: it shows a wide, mirrored piece of what is behind it.
      vec2 q = p;
      q.x -= f * (0.1 + uNoise * 0.42);
      q.y += (hash(vec2(rib, 2.0)) - 0.5) * 0.12 * uNoise;
      vec2 c1 = vec2(0.42 + 0.2 * sin(t * 0.17), 0.08 + 0.2 * cos(t * 0.21)) + uMouse * 0.3;
      vec2 c2 = vec2(0.62 + 0.16 * cos(t * 0.13), -0.3 + 0.14 * sin(t * 0.19));
      float ribbon = q.x * 0.9 + q.y * 0.6 - 0.26 - 0.16 * sin(t * 0.14 + q.y * 2.4);
      float wash = exp(-ribbon * ribbon * 7.0);
      float a = exp(-dot(q - c1, q - c1) * 6.0);
      float b = exp(-dot(q - c2, q - c2) * 9.0);
      float calm = smoothstep(-0.75, 0.2, p.x);                 // quiet at the left, where the words are
      vec3 col = mix(uBg, uColA, clamp(wash * 0.8 + a * 0.7, 0.0, 1.0) * mix(0.25, 1.0, calm) * uIntensity);
      col = mix(col, uColB, clamp(a * 0.85 + b * 0.9, 0.0, 1.0) * calm * uIntensity);
      col = mix(col, vec3(1.0), a * a * mix(0.4, 0.75, L) * calm * uIntensity);
      // The glass itself: a dark side and a bright side to every rib, following the light behind it.
      float lit = clamp(wash * 0.6 + a + b * 0.7, 0.0, 1.0) * mix(0.35, 1.0, calm);
      float dark = smoothstep(0.35, 1.0, f);
      float shine = exp(-pow((f + 0.72) * 6.0, 2.0));
      col = mix(col, mix(uBg * 0.55, mix(uColA, uColB, 0.6), L), dark * (0.18 + 0.5 * lit) * uIntensity);
      col = mix(col, mix(uColB, vec3(1.0), 0.5 + 0.5 * L), shine * (0.05 + 0.5 * lit) * uIntensity);
      return col;
    }`,

  // Threads: a sheaf of fine lines that gathers and fans out, a light running along each. uNoise = how wavy.
  threads: /* glsl */ `
    vec3 scene(vec2 uv, float t) {
      float L = pageLight();
      float a = uRes.x / uRes.y;
      vec2 p = (uv - 0.5) * vec2(a, 1.0) - vec2(0.0, uMouse.y * 0.08);
      float px = 1.0 / uRes.y;
      float x = p.x + uMouse.x * 0.1;
      // The sheaf: tight on the left, open on the right.
      float open = 0.05 + 0.36 * smoothstep(-0.9, 0.9, x + 0.12 * sin(t * 0.13));
      float mid = -0.08 + sin(x * 1.5 - t * 0.12) * 0.12 + sin(x * 0.7 + t * 0.07) * 0.06;
      float amp = 0.25 + uNoise * 1.5;
      vec3 col = mix(uBg, uColA, exp(-pow((p.y - mid) / (open + 0.16), 2.0) * 1.6) * mix(0.34, 0.6, L) * uIntensity);
      for (int i = 0; i < 34; i++) {
        float f = float(i) / 33.0;
        float k = f - 0.5;
        float y = mid + k * open * 1.7
          + sin(x * (2.1 + f * 1.2) + t * 0.22 + f * 5.0) * 0.075 * amp * open * 2.4
          + sin(x * (4.3 - f * 1.4) - t * 0.17 + f * 9.0) * 0.03 * amp * open * 2.4;
        // Distance to the line itself (not straight down), so steep parts keep their width.
        float slope = cos(x * (2.1 + f * 1.2) + t * 0.22 + f * 5.0) * (2.1 + f * 1.2) * 0.075 * amp * open * 2.4;
        float d = abs(p.y - y) / sqrt(1.0 + slope * slope);
        float depth = 0.5 + 0.5 * sin(f * 21.0 + 1.0);
        float w = px * (0.7 + depth * 0.9);
        float line = smoothstep(w + px, w * 0.3, d) * (0.16 + 0.44 * depth);
        float run = fract(x * 0.32 - t * (0.035 + 0.03 * depth) + hash(vec2(float(i), 3.0)));
        float spark = pow(run, 14.0) * smoothstep(1.0, 0.985, run);
        vec3 c = mix(uColB, mix(vec3(1.0), uColB * 0.6, L), spark);
        col = mix(col, c, clamp(line * (1.0 + spark * 2.0), 0.0, 1.0) * (0.3 + 0.7 * uIntensity));
        col += (1.0 - L) * uColB * exp(-d * 90.0) * spark * 0.35 * uIntensity;
      }
      return col;
    }`,

  // Tide: open water under a low moon. uNoise = the swell.
  tide: /* glsl */ `
    float sea(vec2 w, float t) {
      float s = noise(w * vec2(0.55, 0.9) + vec2(t * 0.1, t * 0.32)) * 1.1;
      s += noise(w * vec2(1.3, 2.1) + vec2(-t * 0.18, t * 0.45)) * 0.5;
      s += noise(w * vec2(3.1, 4.6) + vec2(t * 0.25, t * 0.6)) * 0.22;
      s += noise(w * vec2(7.3, 9.7) + vec2(-t * 0.4, t * 0.8)) * 0.07;
      return s;
    }
    vec3 scene(vec2 uv, float t) {
      float L = pageLight();
      vec2 p = (uv - 0.5) * vec2(uRes.x / uRes.y, 1.0);
      p.x += uMouse.x * 0.05;
      float hz = 0.1 + uMouse.y * 0.02;
      float mx = 0.34;                                          // the moon, right of the middle
      float y = p.y - hz;
      // Sky: a glow resting on the horizon, thin cloud across it.
      float cloud = fbm(vec2(p.x * 1.6 - t * 0.015, y * 7.0));
      float halo = exp(-length(vec2((p.x - mx) * 0.8, y - 0.05)) * 3.6);
      vec3 sky = mix(uBg, uColA, clamp(exp(-abs(y) * 5.0) * 0.5 + halo * (0.5 + cloud * 0.7), 0.0, 1.0) * uIntensity);
      sky = mix(sky, mix(uColB, vec3(1.0), L), halo * halo * (0.5 + 0.6 * cloud) * 0.8 * uIntensity);
      // Water: a flat plane in perspective, its waves tilted by noise.
      float q = max(-y, 0.0005);
      float z = 0.32 / q;
      vec2 w = vec2((p.x - mx) * z, z) * vec2(3.2, 6.5);
      float e = 0.05 + z * 0.05;                                // coarser far away: no shimmer
      float h = sea(w, t);
      vec2 g = vec2(sea(w + vec2(e, 0.0), t) - h, sea(w + vec2(0.0, e), t) - h) / e;
      float swell = 0.3 + uNoise * 1.3;
      g *= swell;
      float far = exp(-q * 9.0);
      float facing = clamp(0.5 + g.y * 0.45, 0.0, 1.0);         // slopes that look back at the sky
      vec3 deep = mix(uBg * 0.55, mix(uBg, uColA, 0.75), L);
      vec3 water = mix(deep, uColA, clamp(facing * 0.5 + far * 0.45, 0.0, 1.0) * uIntensity);
      water = mix(water, uColB, L * smoothstep(0.45, 0.0, facing) * 0.4 * uIntensity);
      // The moon's path: glints where a wave tips the light toward us, wider near the viewer.
      float path = exp(-pow((p.x - mx + g.x * 0.1) / (0.07 + q * 0.42), 2.0));
      float glint = smoothstep(0.56, 0.95, facing + (h - 0.9) * 0.3);
      vec3 shine = mix(mix(uColB, vec3(1.0), 0.45), vec3(1.0), L);
      water = mix(water, shine, clamp(path * (glint * 0.95 + far * 0.3) + glint * 0.07, 0.0, 1.0) * uIntensity);
      vec3 col = mix(water, sky, smoothstep(-0.003, 0.003, y));
      return mix(col, mix(uColB, vec3(1.0), L * 0.6), exp(-abs(y) * 130.0) * (0.12 + 0.5 * exp(-pow((p.x - mx) * 2.4, 2.0))) * uIntensity);
    }`,

  // Blocks: a field of square columns seen from above, rising and falling in slow waves. uNoise = how tall they get.
  blocks: /* glsl */ `
    float tall(vec2 id, float t) {
      float w = sin(dot(id, vec2(0.55, 0.3)) + t * 0.45) + sin(dot(id, vec2(-0.32, 0.6)) - t * 0.33 + hash(id) * 1.4);
      return clamp((w * 0.25 + 0.5) * 0.75 + hash(id + 9.0) * 0.35, 0.0, 1.1) * (0.12 + uNoise * 1.1);
    }
    vec3 look(vec2 p, float t, float L) {
      const vec3 d = vec3(-0.5298, -0.6623, -0.5298);           // where the camera looks: down along the diagonal
      vec3 o = vec3(0.7071, 0.0, -0.7071) * p.x * 5.2 + vec3(-0.4683, 0.7493, -0.4683) * p.y * 5.2;
      o.xz += t * 0.05;
      float top = 1.1 * (0.12 + uNoise * 1.1) + 0.001;
      o += d * ((top - o.y) / d.y);
      vec2 cell = floor(o.xz);
      vec2 inv = 1.0 / abs(d.xz);
      vec2 next = (o.xz - cell) * inv;                          // way to the next column, along each axis
      float now = 0.0, h = 0.0, face = 0.0;
      for (int i = 0; i < 9; i++) {
        h = tall(cell, t);
        if (o.y + d.y * now <= h) break;                         // into its side
        float over = (h - o.y) / d.y;
        if (over < min(next.x, next.y)) { now = over; face = 1.0; break; }
        if (next.x < next.y) { now = next.x; next.x += inv.x; cell.x -= 1.0; face = 2.0; }
        else { now = next.y; next.y += inv.y; cell.y -= 1.0; face = 3.0; }
      }
      vec3 at = o + d * now;
      vec2 e2 = min(fract(at.xz), 1.0 - fract(at.xz));
      float rim = face < 1.5 ? min(e2.x, e2.y) : min(h - at.y, face < 2.5 ? e2.y : e2.x);
      // A lamp over the right of the field; the pointer carries it.
      vec2 off = p - vec2(0.4 + 0.12 * sin(t * 0.16), 0.02 + 0.1 * cos(t * 0.13)) - uMouse * 0.35;
      float lamp = exp(-dot(off, off) * 2.6);
      float rise = smoothstep(0.35, 1.0, h / top);
      float shade = face < 1.5 ? 1.0 : face < 2.5 ? 0.42 : 0.14;
      float deep = face < 1.5 ? 1.0 : smoothstep(-0.9, 0.0, at.y - h);
      vec3 night = mix(uBg, uColA, clamp(shade * deep * (0.12 + lamp * 1.1), 0.0, 1.0) * uIntensity);
      night = mix(night, uColB, clamp(shade * deep * lamp * (0.15 + rise * 0.95), 0.0, 1.0) * uIntensity);
      night = mix(night, mix(uColB, vec3(1.0), 0.4), exp(-rim * 46.0) * lamp * (face < 1.5 ? 0.6 : 0.25) * uIntensity);
      vec3 day = mix(vec3(1.0), uColA, face < 1.5 ? 0.12 + 0.5 * rise * lamp : 0.75);
      day = mix(day, uColB, (face < 1.5 ? 0.0 : face < 2.5 ? 0.25 : 0.7) * (0.35 + 0.65 * lamp));
      day = mix(uBg, day, (0.25 + 0.75 * lamp) * (0.35 + 0.65 * uIntensity));
      return mix(night, day, L);
    }
    vec3 scene(vec2 uv, float t) {
      float L = pageLight();
      vec2 p = (uv - 0.5) * vec2(uRes.x / uRes.y, 1.0);
      vec2 px = vec2(0.25) / uRes.y;
      // Four looks per pixel: clean edges.
      return (look(p + px * vec2(1.0, 0.4), t, L) + look(p + px * vec2(-0.4, 1.0), t, L)
        + look(p + px * vec2(-1.0, -0.4), t, L) + look(p + px * vec2(0.4, -1.0), t, L)) * 0.25;
    }`,

  // Pulse: a field of points running to the horizon, ripples of light passing through. uNoise = ripple height.
  pulse: /* glsl */ `
    float ripple(vec2 w, float t) {
      float a = sin(length(w - vec2(0.7, 2.6)) * 3.4 - t * 0.9);
      float b = sin(length(w - vec2(-2.4, 4.2)) * 2.3 - t * 0.6 + 2.0);
      return a * 0.6 + b * 0.4;
    }
    vec3 scene(vec2 uv, float t) {
      float L = pageLight();
      vec2 p = (uv - 0.5) * vec2(uRes.x / uRes.y, 1.0);
      float y = p.y - 0.2;
      float glow = exp(-abs(y) * 6.0) * exp(-pow((p.x - 0.25) * 1.1, 2.0));
      vec3 sky = mix(uBg, uColA, clamp(glow * 0.75, 0.0, 1.0) * uIntensity);
      sky = mix(sky, uColB, glow * glow * 0.3 * uIntensity);
      float q = max(-y, 0.004);
      // The plane, then twice the plane moved by the wave found there: the field rises and falls.
      float cam = 0.7;
      float lift = 0.015 + uNoise * 0.1;
      vec2 w = vec2(p.x, 1.0) * cam / q;
      w = vec2(p.x, 1.0) * (cam - ripple(w, t) * lift) / q;
      float up = cam - ripple(w, t) * lift;
      w = vec2(p.x, 1.0) * up / q;
      float h = ripple(w, t) * 0.5 + 0.5;
      // The nearest point of the field, put back on the screen and measured there: points stay round.
      vec2 dens = vec2(9.0, 6.0), shift = vec2(uMouse.x, t * 0.1);
      vec2 at = (floor(w * dens + shift) + 0.5 - shift) / dens;
      float q0 = up / max(at.y, 0.05);
      float d = length(vec2(p.x - at.x * q0 / up, q - q0));
      float cell = q * q / 4.2;                                  // one row's height on screen
      float r = (0.25 + 0.9 * h) * min(q * 0.016, cell * 0.3);
      float px = 1.0 / uRes.y;
      float show = smoothstep(r + px, max(r - px, 0.0), d) * min(1.0, r / (0.6 * px));
      float fade = smoothstep(2.0 * px, 5.0 * px, cell);        // too far to tell apart: a soft sheen
      vec3 c = mix(mix(uColA, uColB, 0.35), uColB, smoothstep(0.2, 0.7, h));
      c = mix(c, mix(vec3(1.0), uColB * 0.7, L), smoothstep(0.75, 1.0, h) * 0.8);
      vec3 col = mix(sky, uColA, h * h * mix(0.3, 0.42, L) * exp(-q * 1.8) * uIntensity);
      col = mix(col, uColB, (1.0 - fade) * h * 0.3 * uIntensity);
      float calm = mix(0.16, 1.0, smoothstep(-0.35, 0.3, p.x));   // quiet at the left, where the words are
      col = mix(col, c, show * fade * calm * (0.3 + 0.7 * h) * (0.35 + 0.65 * uIntensity));
      return mix(col, sky, smoothstep(-0.02, 0.0, y));
    }`,
} satisfies Record<string, string>;
