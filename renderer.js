/*
 * GalaxyGS offline spectral Gaussian renderer.
 * Projection / instanced-splat / worker-sort architecture adapted from
 * antimatter15/splat, MIT, Copyright (c) 2023 Kevin Kwok.
 * Upstream ba182b51b7c2ad5738cdd6741cd63336d27470fb; see vendor/.
 * No network requests, remote assets, modules, or external worker scripts.
 */
(function (global) {
  "use strict";

  const TAU = Math.PI * 2;
  // Standard 256-entry Matplotlib 3.5.2 magma lookup table by Nathaniel J.
  // Smith and Stefan van der Walt (CC0 BIDS/colormap data), exported verbatim.
  // No fitted colour polynomial. https://creativecommons.org/publicdomain/zero/1.0/
  // https://github.com/BIDS/colormap | matplotlib/_cm_listed.py
  const MAGMA_RGB = new Float32Array([
    0.001462, 0.000466, 0.013866,
    0.002258, 0.001295, 0.018331,
    0.003279, 0.002305, 0.023708,
    0.004512, 0.003490, 0.029965,
    0.005950, 0.004843, 0.037130,
    0.007588, 0.006356, 0.044973,
    0.009426, 0.008022, 0.052844,
    0.011465, 0.009828, 0.060750,
    0.013708, 0.011771, 0.068667,
    0.016156, 0.013840, 0.076603,
    0.018815, 0.016026, 0.084584,
    0.021692, 0.018320, 0.092610,
    0.024792, 0.020715, 0.100676,
    0.028123, 0.023201, 0.108787,
    0.031696, 0.025765, 0.116965,
    0.035520, 0.028397, 0.125209,
    0.039608, 0.031090, 0.133515,
    0.043830, 0.033830, 0.141886,
    0.048062, 0.036607, 0.150327,
    0.052320, 0.039407, 0.158841,
    0.056615, 0.042160, 0.167446,
    0.060949, 0.044794, 0.176129,
    0.065330, 0.047318, 0.184892,
    0.069764, 0.049726, 0.193735,
    0.074257, 0.052017, 0.202660,
    0.078815, 0.054184, 0.211667,
    0.083446, 0.056225, 0.220755,
    0.088155, 0.058133, 0.229922,
    0.092949, 0.059904, 0.239164,
    0.097833, 0.061531, 0.248477,
    0.102815, 0.063010, 0.257854,
    0.107899, 0.064335, 0.267289,
    0.113094, 0.065492, 0.276784,
    0.118405, 0.066479, 0.286321,
    0.123833, 0.067295, 0.295879,
    0.129380, 0.067935, 0.305443,
    0.135053, 0.068391, 0.315000,
    0.140858, 0.068654, 0.324538,
    0.146785, 0.068738, 0.334011,
    0.152839, 0.068637, 0.343404,
    0.159018, 0.068354, 0.352688,
    0.165308, 0.067911, 0.361816,
    0.171713, 0.067305, 0.370771,
    0.178212, 0.066576, 0.379497,
    0.184801, 0.065732, 0.387973,
    0.191460, 0.064818, 0.396152,
    0.198177, 0.063862, 0.404009,
    0.204935, 0.062907, 0.411514,
    0.211718, 0.061992, 0.418647,
    0.218512, 0.061158, 0.425392,
    0.225302, 0.060445, 0.431742,
    0.232077, 0.059889, 0.437695,
    0.238826, 0.059517, 0.443256,
    0.245543, 0.059352, 0.448436,
    0.252220, 0.059415, 0.453248,
    0.258857, 0.059706, 0.457710,
    0.265447, 0.060237, 0.461840,
    0.271994, 0.060994, 0.465660,
    0.278493, 0.061978, 0.469190,
    0.284951, 0.063168, 0.472451,
    0.291366, 0.064553, 0.475462,
    0.297740, 0.066117, 0.478243,
    0.304081, 0.067835, 0.480812,
    0.310382, 0.069702, 0.483186,
    0.316654, 0.071690, 0.485380,
    0.322899, 0.073782, 0.487408,
    0.329114, 0.075972, 0.489287,
    0.335308, 0.078236, 0.491024,
    0.341482, 0.080564, 0.492631,
    0.347636, 0.082946, 0.494121,
    0.353773, 0.085373, 0.495501,
    0.359898, 0.087831, 0.496778,
    0.366012, 0.090314, 0.497960,
    0.372116, 0.092816, 0.499053,
    0.378211, 0.095332, 0.500067,
    0.384299, 0.097855, 0.501002,
    0.390384, 0.100379, 0.501864,
    0.396467, 0.102902, 0.502658,
    0.402548, 0.105420, 0.503386,
    0.408629, 0.107930, 0.504052,
    0.414709, 0.110431, 0.504662,
    0.420791, 0.112920, 0.505215,
    0.426877, 0.115395, 0.505714,
    0.432967, 0.117855, 0.506160,
    0.439062, 0.120298, 0.506555,
    0.445163, 0.122724, 0.506901,
    0.451271, 0.125132, 0.507198,
    0.457386, 0.127522, 0.507448,
    0.463508, 0.129893, 0.507652,
    0.469640, 0.132245, 0.507809,
    0.475780, 0.134577, 0.507921,
    0.481929, 0.136891, 0.507989,
    0.488088, 0.139186, 0.508011,
    0.494258, 0.141462, 0.507988,
    0.500438, 0.143719, 0.507920,
    0.506629, 0.145958, 0.507806,
    0.512831, 0.148179, 0.507648,
    0.519045, 0.150383, 0.507443,
    0.525270, 0.152569, 0.507192,
    0.531507, 0.154739, 0.506895,
    0.537755, 0.156894, 0.506551,
    0.544015, 0.159033, 0.506159,
    0.550287, 0.161158, 0.505719,
    0.556571, 0.163269, 0.505230,
    0.562866, 0.165368, 0.504692,
    0.569172, 0.167454, 0.504105,
    0.575490, 0.169530, 0.503466,
    0.581819, 0.171596, 0.502777,
    0.588158, 0.173652, 0.502035,
    0.594508, 0.175701, 0.501241,
    0.600868, 0.177743, 0.500394,
    0.607238, 0.179779, 0.499492,
    0.613617, 0.181811, 0.498536,
    0.620005, 0.183840, 0.497524,
    0.626401, 0.185867, 0.496456,
    0.632805, 0.187893, 0.495332,
    0.639216, 0.189921, 0.494150,
    0.645633, 0.191952, 0.492910,
    0.652056, 0.193986, 0.491611,
    0.658483, 0.196027, 0.490253,
    0.664915, 0.198075, 0.488836,
    0.671349, 0.200133, 0.487358,
    0.677786, 0.202203, 0.485819,
    0.684224, 0.204286, 0.484219,
    0.690661, 0.206384, 0.482558,
    0.697098, 0.208501, 0.480835,
    0.703532, 0.210638, 0.479049,
    0.709962, 0.212797, 0.477201,
    0.716387, 0.214982, 0.475290,
    0.722805, 0.217194, 0.473316,
    0.729216, 0.219437, 0.471279,
    0.735616, 0.221713, 0.469180,
    0.742004, 0.224025, 0.467018,
    0.748378, 0.226377, 0.464794,
    0.754737, 0.228772, 0.462509,
    0.761077, 0.231214, 0.460162,
    0.767398, 0.233705, 0.457755,
    0.773695, 0.236249, 0.455289,
    0.779968, 0.238851, 0.452765,
    0.786212, 0.241514, 0.450184,
    0.792427, 0.244242, 0.447543,
    0.798608, 0.247040, 0.444848,
    0.804752, 0.249911, 0.442102,
    0.810855, 0.252861, 0.439305,
    0.816914, 0.255895, 0.436461,
    0.822926, 0.259016, 0.433573,
    0.828886, 0.262229, 0.430644,
    0.834791, 0.265540, 0.427671,
    0.840636, 0.268953, 0.424666,
    0.846416, 0.272473, 0.421631,
    0.852126, 0.276106, 0.418573,
    0.857763, 0.279857, 0.415496,
    0.863320, 0.283729, 0.412403,
    0.868793, 0.287728, 0.409303,
    0.874176, 0.291859, 0.406205,
    0.879464, 0.296125, 0.403118,
    0.884651, 0.300530, 0.400047,
    0.889731, 0.305079, 0.397002,
    0.894700, 0.309773, 0.393995,
    0.899552, 0.314616, 0.391037,
    0.904281, 0.319610, 0.388137,
    0.908884, 0.324755, 0.385308,
    0.913354, 0.330052, 0.382563,
    0.917689, 0.335500, 0.379915,
    0.921884, 0.341098, 0.377376,
    0.925937, 0.346844, 0.374959,
    0.929845, 0.352734, 0.372677,
    0.933606, 0.358764, 0.370541,
    0.937221, 0.364929, 0.368567,
    0.940687, 0.371224, 0.366762,
    0.944006, 0.377643, 0.365136,
    0.947180, 0.384178, 0.363701,
    0.950210, 0.390820, 0.362468,
    0.953099, 0.397563, 0.361438,
    0.955849, 0.404400, 0.360619,
    0.958464, 0.411324, 0.360014,
    0.960949, 0.418323, 0.359630,
    0.963310, 0.425390, 0.359469,
    0.965549, 0.432519, 0.359529,
    0.967671, 0.439703, 0.359810,
    0.969680, 0.446936, 0.360311,
    0.971582, 0.454210, 0.361030,
    0.973381, 0.461520, 0.361965,
    0.975082, 0.468861, 0.363111,
    0.976690, 0.476226, 0.364466,
    0.978210, 0.483612, 0.366025,
    0.979645, 0.491014, 0.367783,
    0.981000, 0.498428, 0.369734,
    0.982279, 0.505851, 0.371874,
    0.983485, 0.513280, 0.374198,
    0.984622, 0.520713, 0.376698,
    0.985693, 0.528148, 0.379371,
    0.986700, 0.535582, 0.382210,
    0.987646, 0.543015, 0.385210,
    0.988533, 0.550446, 0.388365,
    0.989363, 0.557873, 0.391671,
    0.990138, 0.565296, 0.395122,
    0.990871, 0.572706, 0.398714,
    0.991558, 0.580107, 0.402441,
    0.992196, 0.587502, 0.406299,
    0.992785, 0.594891, 0.410283,
    0.993326, 0.602275, 0.414390,
    0.993834, 0.609644, 0.418613,
    0.994309, 0.616999, 0.422950,
    0.994738, 0.624350, 0.427397,
    0.995122, 0.631696, 0.431951,
    0.995480, 0.639027, 0.436607,
    0.995810, 0.646344, 0.441361,
    0.996096, 0.653659, 0.446213,
    0.996341, 0.660969, 0.451160,
    0.996580, 0.668256, 0.456192,
    0.996775, 0.675541, 0.461314,
    0.996925, 0.682828, 0.466526,
    0.997077, 0.690088, 0.471811,
    0.997186, 0.697349, 0.477182,
    0.997254, 0.704611, 0.482635,
    0.997325, 0.711848, 0.488154,
    0.997351, 0.719089, 0.493755,
    0.997351, 0.726324, 0.499428,
    0.997341, 0.733545, 0.505167,
    0.997285, 0.740772, 0.510983,
    0.997228, 0.747981, 0.516859,
    0.997138, 0.755190, 0.522806,
    0.997019, 0.762398, 0.528821,
    0.996898, 0.769591, 0.534892,
    0.996727, 0.776795, 0.541039,
    0.996571, 0.783977, 0.547233,
    0.996369, 0.791167, 0.553499,
    0.996162, 0.798348, 0.559820,
    0.995932, 0.805527, 0.566202,
    0.995680, 0.812706, 0.572645,
    0.995424, 0.819875, 0.579140,
    0.995131, 0.827052, 0.585701,
    0.994851, 0.834213, 0.592307,
    0.994524, 0.841387, 0.598983,
    0.994222, 0.848540, 0.605696,
    0.993866, 0.855711, 0.612482,
    0.993545, 0.862859, 0.619299,
    0.993170, 0.870024, 0.626189,
    0.992831, 0.877168, 0.633109,
    0.992440, 0.884330, 0.640099,
    0.992089, 0.891470, 0.647116,
    0.991688, 0.898627, 0.654202,
    0.991332, 0.905763, 0.661309,
    0.990930, 0.912915, 0.668481,
    0.990570, 0.920049, 0.675675,
    0.990175, 0.927196, 0.682926,
    0.989815, 0.934329, 0.690198,
    0.989434, 0.941470, 0.697519,
    0.989077, 0.948604, 0.704863,
    0.988717, 0.955742, 0.712242,
    0.988367, 0.962878, 0.719649,
    0.988033, 0.970012, 0.727077,
    0.987691, 0.977154, 0.734536,
    0.987387, 0.984288, 0.742002,
    0.987053, 0.991438, 0.749504,
  ]);
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
  const sub = (a, b) => a.map((x, i) => x - b[i]);
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  function normal(a) {
    const n = Math.hypot(...a);
    if (!(n > 1e-12)) throw new Error("Camera direction is degenerate.");
    return a.map(x => x / n);
  }

  // The worker retains only positions. Stable counting passes preserve exact
  // Float32 depth order, including negative depths; no coarse depth bins.
  function sortingWorker(scope) {
    let xyz, count = 0, keys, first, second;
    const counts = new Uint32Array(65536);
    const scalar = new Float32Array(1);
    const bits = new Uint32Array(scalar.buffer);
    scope.onmessage = function (event) {
      const msg = event.data;
      if (msg.xyz) {
        xyz = new Float32Array(msg.xyz);
        count = xyz.length / 3;
        keys = new Uint32Array(count);
        first = new Uint32Array(count);
        second = new Uint32Array(count);
        return;
      }
      if (!xyz || !msg.view) return;
      const start = performance.now(), v = msg.view;
      for (let i = 0; i < count; i++) {
        scalar[0] = v[2] * xyz[3 * i] + v[6] * xyz[3 * i + 1] + v[10] * xyz[3 * i + 2] + v[14];
        const u = bits[0];
        const ascending = (u & 0x80000000) ? ~u : (u ^ 0x80000000);
        keys[i] = ~ascending; // Far-to-near, for premultiplied OVER.
        first[i] = i;
      }
      let source = first, destination = second;
      for (let shift = 0; shift <= 16; shift += 16) {
        counts.fill(0);
        for (let i = 0; i < count; i++) counts[(keys[source[i]] >>> shift) & 65535]++;
        let prefix = 0;
        for (let i = 0; i < counts.length; i++) {
          const n = counts[i]; counts[i] = prefix; prefix += n;
        }
        for (let i = 0; i < count; i++) {
          const index = source[i];
          destination[counts[(keys[index] >>> shift) & 65535]++] = index;
        }
        const swap = source; source = destination; destination = swap;
      }
      // Transfer a result copy so reusable worker arrays remain attached.
      const order = source.slice();
      scope.postMessage({order: order.buffer, sequence: msg.sequence, milliseconds: performance.now() - start}, [order.buffer]);
    };
  }

  const SPLAT_VERTEX = `#version 300 es
precision highp float;
precision highp int;
layout(location=0) in vec2 corner;
layout(location=1) in uint pointIndex;
uniform sampler2D positions, covarianceA, covarianceB, emissions, opacities;
uniform int textureWidth, band;
uniform mat4 view;
uniform vec2 viewport, focal, principal;
uniform float nearPlane, covarianceFloor, supportSigma, alphaCutoff;
uniform bool antialiasing, tightBounds;
flat out vec3 conic;
flat out vec2 lightAlpha;
out vec2 pixelOffset;
void main() {
  ivec2 uv = ivec2(int(pointIndex) % textureWidth, int(pointIndex) / textureWidth);
  vec3 point = texelFetch(positions, uv, 0).xyz;
  vec3 camera = (view * vec4(point, 1.0)).xyz;
  float opacity = texelFetch(opacities, uv, 0)[band];
  gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  pixelOffset = vec2(0.0); conic = vec3(1.0, 0.0, 1.0); lightAlpha = vec2(0.0);
  if (camera.z <= nearPlane || opacity < alphaCutoff) return;
  vec4 ca = texelFetch(covarianceA, uv, 0);
  vec2 cb = texelFetch(covarianceB, uv, 0).xy;
  mat3 sigma = mat3(ca.x, ca.y, ca.z, ca.y, ca.w, cb.x, ca.z, cb.x, cb.y);
  // Native rasterizer bounds only the Jacobian, not the projected center.
  vec2 bounded = clamp(camera.xy / camera.z, -1.3 * viewport / (2.0 * focal), 1.3 * viewport / (2.0 * focal));
  vec3 right = vec3(view[0][0], view[1][0], view[2][0]);
  vec3 up = vec3(view[0][1], view[1][1], view[2][1]);
  vec3 forward = vec3(view[0][2], view[1][2], view[2][2]);
  vec3 jx = (focal.x / camera.z) * (right - bounded.x * forward);
  vec3 jy = (focal.y / camera.z) * (up - bounded.y * forward);
  float originalA = dot(jx, sigma * jx);
  float originalD = dot(jy, sigma * jy);
  float a = originalA + covarianceFloor;
  float b = dot(jx, sigma * jy);
  float d = originalD + covarianceFloor;
  float determinant = a * d - b * b;
  if (determinant <= 0.0) return;
  conic = vec3(d, -b, a) / determinant;
  float middle = 0.5 * (a + d);
  float eigenRadius = sqrt(max(0.001, 0.25 * (a - d) * (a - d) + b * b));
  float radius = ceil(supportSigma * sqrt(max(0.0, middle + eigenRadius)));
  vec2 center = principal + focal * camera.xy / camera.z;
  // Native 16x16 tile support, including tile-edge padding; convert from
  // integer-centered top-left CUDA pixels to WebGL bottom-left edge space.
  vec2 nativeCenter = vec2(center.x - 0.5, viewport.y - center.y - 0.5);
  vec2 grid = ceil(viewport / 16.0);
  vec2 tileMin = clamp(floor((nativeCenter - radius) / 16.0), vec2(0.0), grid);
  vec2 tileMax = clamp(floor((nativeCenter + radius + 15.0) / 16.0), vec2(0.0), grid);
  if (any(lessThanEqual(tileMax, tileMin))) return;
  vec2 minimum = vec2(tileMin.x * 16.0, viewport.y - tileMax.y * 16.0);
  vec2 maximum = vec2(tileMax.x * 16.0, viewport.y - tileMin.y * 16.0);
  if (antialiasing) opacity *= sqrt(max(0.000025, (originalA * originalD - b * b) / determinant));
  if (tightBounds) {
    if (opacity < alphaCutoff) return;
    // The fragment shader discards below alphaCutoff. Clip its Gaussian
    // ellipse's bounding box against the native tiles, with a one-pixel margin.
    vec2 extent = sqrt(2.0 * max(0.0, log(opacity / alphaCutoff)) * vec2(a, d)) + 1.0;
    minimum = max(minimum, floor(center - extent));
    maximum = min(maximum, ceil(center + extent));
    if (any(lessThanEqual(maximum, minimum))) return;
  }
  vec2 pixel = mix(minimum, maximum, 0.5 * (corner + 1.0));
  pixelOffset = pixel - center;
  gl_Position = vec4(2.0 * pixel / viewport - 1.0, 0.0, 1.0);
  lightAlpha = vec2(texelFetch(emissions, uv, 0)[band], opacity);
}`;

  const SPLAT_FRAGMENT = `#version 300 es
precision highp float;
flat in vec3 conic;
flat in vec2 lightAlpha;
in vec2 pixelOffset;
uniform float alphaCutoff;
out vec4 outputColor;
void main() {
  float power = -0.5 * (conic.x * pixelOffset.x * pixelOffset.x + conic.z * pixelOffset.y * pixelOffset.y) - conic.y * pixelOffset.x * pixelOffset.y;
  if (power > 0.0) discard;
  float alpha = min(0.99, lightAlpha.y * exp(power));
  if (alpha < alphaCutoff) discard;
  outputColor = vec4(vec3(lightAlpha.x * alpha), alpha);
}`;

  const SCREEN_VERTEX = `#version 300 es
precision highp float;
out vec2 uv;
void main() {
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  uv = p;
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;

  const DISPLAY_FRAGMENT = `#version 300 es
precision highp float;
in vec2 uv;
uniform sampler2D redImage, greenImage, blueImage, magmaLUT, validMask;
uniform bool singleBand, useValidMask;
uniform float soft, upper, exposure;
out vec4 outputColor;
float inverseSinh(float x) { return x > 1e10 ? log(x) + 0.6931471805599453 : log(x + sqrt(x * x + 1.0)); }
void main() {
  if (useValidMask && texture(validMask, uv).r < 0.5) {
    outputColor = vec4(0.0, 0.0, 0.0, 1.0);
    return;
  }
  vec3 radiance = max(vec3(0.0), vec3(texture(redImage, uv).r, texture(greenImage, uv).r, texture(blueImage, uv).r)) * exposure;
  float intensity = (radiance.r + radiance.g + radiance.b) / 3.0;
  float stretched = inverseSinh(intensity / soft) / inverseSinh(upper / soft);
  if (singleBand) {
    // ListedColormap uses floor(value * N), clamped at N - 1, not an
    // interpolated or per-channel colour fit.
    int index = min(255, int(clamp(stretched, 0.0, 1.0) * 256.0));
    outputColor = vec4(texelFetch(magmaLUT, ivec2(index, 0), 0).rgb, 1.0);
    return;
  }
  vec3 color = intensity > 0.0 ? radiance * (stretched / intensity) : vec3(0.0);
  // A common compression preserves channel ratios even above display white.
  color /= max(1.0, max(color.r, max(color.g, color.b)));
  outputColor = vec4(clamp(color, 0.0, 1.0), 1.0);
}`;

  function program(gl, vertex, fragment) {
    const shaders = [gl.VERTEX_SHADER, gl.FRAGMENT_SHADER].map((type, i) => {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, i ? fragment : vertex); gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
        const reason = gl.getShaderInfoLog(shader); gl.deleteShader(shader); throw new Error(reason);
      }
      return shader;
    });
    const result = gl.createProgram();
    shaders.forEach(shader => gl.attachShader(result, shader)); gl.linkProgram(result);
    shaders.forEach(shader => gl.deleteShader(shader));
    if (!gl.getProgramParameter(result, gl.LINK_STATUS)) {
      const reason = gl.getProgramInfoLog(result); gl.deleteProgram(result); throw new Error(reason);
    }
    return result;
  }

  function texture(gl, width, height, internalFormat, data) {
    const result = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, result);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, internalFormat, width, height, 0, gl.RGBA, gl.FLOAT, data || null);
    return result;
  }

  function testHDR(gl, format) {
    const probe = program(gl, SCREEN_VERTEX, `#version 300 es
precision highp float;
uniform vec4 value;
out vec4 outputColor;
void main() { outputColor = value; }`);
    const target = texture(gl, 1, 1, format, null), fbo = gl.createFramebuffer(), vao = gl.createVertexArray();
    let ok = false;
    try {
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, target, 0);
      if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) return false;
      gl.bindVertexArray(vao); gl.viewport(0, 0, 1, 1); gl.useProgram(probe);
      gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
      const location = gl.getUniformLocation(probe, "value");
      gl.uniform4f(location, 0.6, 0, 0, 0.6); gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.enable(gl.BLEND); gl.blendEquation(gl.FUNC_ADD); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.uniform4f(location, 0.1, 0, 0, 0.25); gl.drawArrays(gl.TRIANGLES, 0, 3);
      const pixel = new Float32Array(4);
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.FLOAT, pixel);
      ok = gl.getError() === gl.NO_ERROR && Math.abs(pixel[0] - 0.55) < 0.003 && Math.abs(pixel[3] - 0.7) < 0.003;
    } finally {
      gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.bindVertexArray(null); gl.disable(gl.BLEND);
      gl.deleteFramebuffer(fbo); gl.deleteTexture(target); gl.deleteVertexArray(vao); gl.deleteProgram(probe);
      for (let i = 0; i < 8 && gl.getError() !== gl.NO_ERROR; i++) { /* discard probe errors */ }
    }
    return ok;
  }

  class GalaxyRenderer {
    constructor(canvas, options) {
      this.canvas = canvas; this.options = options || {}; this.disposed = false;
      this.onStatus = this.options.onStatus || function () {};
      this.onFrame = this.options.onFrame || function () {};
      this.onCameraChange = this.options.onCameraChange || function () {};
      this.gl = canvas.getContext("webgl2", {alpha: false, antialias: false, preserveDrawingBuffer: true, premultipliedAlpha: false});
      if (!this.gl) throw new Error("This viewer needs a browser with WebGL 2 enabled.");
      const gl = this.gl;
      if (!gl.getExtension("EXT_color_buffer_float")) throw new Error("This device cannot render floating-point spectral images.");
      const floatBlend = gl.getExtension("EXT_float_blend");
      this.hdrFormat = this.options.hdrPrecision !== "float16" && floatBlend && testHDR(gl, gl.RGBA32F) ? gl.RGBA32F : gl.RGBA16F;
      if (this.hdrFormat === gl.RGBA16F && !testHDR(gl, gl.RGBA16F)) throw new Error("Floating-point image blending is unavailable on this device.");
      this.hdrPrecision = this.hdrFormat === gl.RGBA32F ? "float32" : "float16";
      this.splatProgram = program(gl, SPLAT_VERTEX, SPLAT_FRAGMENT);
      this.displayProgram = program(gl, SCREEN_VERTEX, DISPLAY_FRAGMENT);
      this.splatUniforms = {};
      ["positions", "covarianceA", "covarianceB", "emissions", "opacities", "textureWidth", "band", "view", "viewport", "focal", "principal", "nearPlane", "covarianceFloor", "supportSigma", "alphaCutoff", "antialiasing", "tightBounds"].forEach(name => this.splatUniforms[name] = gl.getUniformLocation(this.splatProgram, name));
      this.displayUniforms = {};
      ["redImage", "greenImage", "blueImage", "magmaLUT", "singleBand", "validMask", "useValidMask", "soft", "upper", "exposure"].forEach(name => this.displayUniforms[name] = gl.getUniformLocation(this.displayProgram, name));
      const magmaRGBA = new Float32Array(256 * 4);
      for (let i = 0; i < 256; i++) {
        magmaRGBA.set(MAGMA_RGB.subarray(i * 3, i * 3 + 3), i * 4); magmaRGBA[i * 4 + 3] = 1;
      }
      this.magmaTexture = texture(gl, 256, 1, gl.RGBA32F, magmaRGBA);
      this.splatVAO = gl.createVertexArray(); this.screenVAO = gl.createVertexArray();
      this.quadBuffer = gl.createBuffer(); this.indexBuffer = gl.createBuffer();
      gl.bindVertexArray(this.splatVAO);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.quadBuffer); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
      gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.indexBuffer); gl.enableVertexAttribArray(1); gl.vertexAttribIPointer(1, 1, gl.UNSIGNED_INT, 0, 0); gl.vertexAttribDivisor(1, 1);
      gl.bindVertexArray(null);
      this.dataTextures = []; this.targets = []; this.data = null; this.mode = null;
      this.sequence = 0; this.sortedSequence = -1; this.sortBusy = false; this.pointCount = 0; this.frame = 0; this.listeners = [];
      this.camera = null; this.pixelRatio = Math.min(this.options.pixelRatio || global.devicePixelRatio || 1, 2);
      this.repeatBand = false; this.inMotion = false; this.activePointers = 0; this.motionTimer = 0;
      this.motionScale = clamp(Number(this.options.motionScale) || 1, 0.25, 1);
      this.resize();
      this._bindInteractions();
      this._listen(global, "resize", () => this.resize());
      this._listen(canvas, "webglcontextlost", event => {event.preventDefault(); this.onStatus({state: "error", message: "The graphics context was lost. Reload to reopen the galaxy."});});
    }

    _listen(target, name, callback, options) {
      target.addEventListener(name, callback, options); this.listeners.push([target, name, callback, options]);
    }

    _dropScene() {
      if (this.worker) this.worker.terminate(); this.worker = null;
      this.dataTextures.forEach(item => this.gl.deleteTexture(item)); this.dataTextures = [];
      this.data = null; this.pointCount = 0; this.sortBusy = false; this.sortedSequence = -1;
      if (this.pendingLoad) {this.pendingLoad.resolve(false); this.pendingLoad = null;}
    }

    async setData(data) {
      if (this.disposed) throw new Error("Renderer has been disposed.");
      const h = data.header, n = Number(h.pointCount), b = h.bandIndices.length;
      if (!Number.isInteger(n) || n < 1 || b < 1) throw new Error("The model asset is empty.");
      for (const [name, size] of [["xyz", 3 * n], ["covariance", 6 * n], ["radiance", b * n], ["opacity", b * n]]) {
        if (!(data[name] instanceof Float32Array) || data[name].length !== size) throw new Error("Incorrect model array: " + name);
      }
      this._dropScene(); this.data = data; this.pointCount = n; this.header = h; this.sequence++;
      this.resize();
      this.onStatus({state: "preparing", message: "Preparing the galaxy…", progress: 0});
      const gl = this.gl, maximum = gl.getParameter(gl.MAX_TEXTURE_SIZE);
      this.textureWidth = Math.min(2048, maximum);
      this.textureHeight = Math.ceil(n / this.textureWidth);
      if (this.textureHeight > maximum) throw new Error("This galaxy exceeds the device texture capacity.");
      const storage = new Float32Array(this.textureWidth * this.textureHeight * 4);
      for (let layout = 0; layout < 3; layout++) {
        storage.fill(0);
        for (let i = 0; i < n; i++) {
          const base = 4 * i;
          if (layout === 0) {
            storage[base] = data.xyz[3 * i]; storage[base + 1] = data.xyz[3 * i + 1]; storage[base + 2] = data.xyz[3 * i + 2];
          } else if (layout === 1) {
            storage[base] = data.covariance[6 * i]; storage[base + 1] = data.covariance[6 * i + 1]; storage[base + 2] = data.covariance[6 * i + 2]; storage[base + 3] = data.covariance[6 * i + 3];
          } else {
            storage[base] = data.covariance[6 * i + 4]; storage[base + 1] = data.covariance[6 * i + 5];
          }
        }
        this.dataTextures.push(texture(gl, this.textureWidth, this.textureHeight, gl.RGBA32F, storage));
      }
      const workerURL = URL.createObjectURL(new Blob(["(", sortingWorker.toString(), ")(self);"], {type: "application/javascript"}));
      this.worker = new Worker(workerURL); URL.revokeObjectURL(workerURL);
      const currentWorker = this.worker;
      this.worker.onmessage = event => {
        if (this.disposed || !this.data || this.worker !== currentWorker) return;
        gl.bindBuffer(gl.ARRAY_BUFFER, this.indexBuffer); gl.bufferData(gl.ARRAY_BUFFER, new Uint32Array(event.data.order), gl.DYNAMIC_DRAW);
        this.sortedSequence = event.data.sequence; this.sortBusy = false; this.sortMilliseconds = event.data.milliseconds;
        if (this.sequence !== this.sortedSequence) this._sort();
        this._schedule();
      };
      this.worker.onerror = event => {
        const error = new Error("The galaxy sorting worker failed: " + (event.message || "unavailable"));
        this.onStatus({state: "error", message: error.message});
        if (this.pendingLoad) {this.pendingLoad.reject(error); this.pendingLoad = null;}
      };
      const positionsCopy = data.xyz.slice();
      this.worker.postMessage({xyz: positionsCopy.buffer}, [positionsCopy.buffer]);
      const profiles = h.displayProfiles || {};
      const initial = Array.isArray(profiles) ? profiles[0] : profiles[Object.keys(profiles)[0]];
      this.mode = null;
      this.setMode(initial || {kind: "single", bands: [h.bandIndices[0], h.bandIndices[0], h.bandIndices[0]], soft: 0.01, upper: 1, exposure: 1});
      this.resetCamera();
      const done = new Promise((resolve, reject) => {this.pendingLoad = {resolve, reject};});
      this.onStatus({state: "sorting", message: "Opening the view…", progress: 0.9});
      this._sort();
      return done;
    }

    setMode(mode) {
      if (!this.data) {this.mode = mode; return;}
      const h = this.header, bands = mode.bands || [];
      const selected = bands.length === 1 ? [bands[0], bands[0], bands[0]] : bands.slice();
      if (selected.length !== 3) throw new Error("Choose one band or three RGB bands.");
      const local = selected.map(band => h.bandIndices.indexOf(band));
      if (local.some(index => index < 0)) throw new Error("A selected wavelength is not present in this model asset.");
      const sameBands = this.mode && this.mode.bands.every((band, i) => band === selected[i]);
      if (sameBands) {
        const updated = Object.assign({}, this.mode, mode, {bands: selected});
        if (!(updated.soft > 0) || !(updated.upper > 0) || !(updated.exposure > 0)) throw new Error("Display softening, upper intensity and exposure must be positive.");
        this.mode = updated; this._schedule(); return;
      }
      const maximum = Math.max(...local.map(index => Number(h.radianceMax[index]) || 0));
      this.hdrScale = maximum > 0 ? maximum : 1;
      const n = this.pointCount, b = h.bandIndices.length, gl = this.gl;
      const staging = new Float32Array(this.textureWidth * this.textureHeight * 4);
      while (this.dataTextures.length > 3) gl.deleteTexture(this.dataTextures.pop());
      for (let alpha = 0; alpha < 2; alpha++) {
        staging.fill(0);
        const source = alpha ? this.data.opacity : this.data.radiance;
        const divisor = alpha ? 1 : this.hdrScale;
        for (let i = 0; i < n; i++) {
          for (let c = 0; c < 3; c++) staging[4 * i + c] = source[b * i + local[c]] / divisor;
        }
        this.dataTextures.push(texture(gl, this.textureWidth, this.textureHeight, gl.RGBA32F, staging));
      }
      this.mode = Object.assign({kind: "single", soft: 0.01, upper: 1, exposure: 1}, mode, {bands: selected});
      if (!(this.mode.soft > 0) || !(this.mode.upper > 0) || !(this.mode.exposure > 0)) throw new Error("Display softening, upper intensity and exposure must be positive.");
      // Repeated spectral channels are the same physical image. Share their
      // HDR target rather than compositing the same points several times.
      const repeatBand = local.every(index => index === local[0]);
      if (this.repeatBand !== repeatBand) {this.repeatBand = repeatBand; this.resize();}
      this._schedule();
    }


    getCamera() {
      return this.camera ? JSON.parse(JSON.stringify(this.camera)) : null;
    }

    setCamera(camera) {
      if (!this.data) return;
      const h = this.header, target = (camera.target || h.center || [0, 0, 0]).slice();
      const radius = Math.max(Number(h.radius) || 1, 1e-6);
      const position = (camera.position || [target[0], target[1] - 3 * radius, target[2] + radius]).slice();
      this.camera = Object.assign({fov: 40, near: radius * 1e-4, far: radius * 100, up: [0, 0, 1]}, camera, {position, target});
      this.camera.up = normal(this.camera.up);
      this.camera.distance = Math.hypot(...sub(position, target));
      this.camera.referenceDistance = camera.referenceDistance || this.camera.distance;
      this._viewChanged(false, "setCamera");
    }

    _cameraMatrices() {
      const c = this.camera, forward = normal(sub(c.target, c.position));
      let right = cross(forward, c.up);
      if (Math.hypot(...right) < 1e-6) right = cross(forward, Math.abs(forward[2]) < 0.9 ? [0, 0, 1] : [0, 1, 0]);
      right = normal(right); const up = normal(cross(right, forward));
      this.view = new Float32Array([right[0], up[0], forward[0], 0, right[1], up[1], forward[1], 0, right[2], up[2], forward[2], 0, -dot(right, c.position), -dot(up, c.position), -dot(forward, c.position), 1]);
      const w = this.canvas.width, h = this.canvas.height;
      if (c.fx > 0 && c.fy > 0 && c.width > 0 && c.height > 0) {
        // Preserve angular scale; center the original camera frame when the
        // browser canvas has a different aspect ratio.
        const scale = Math.min(w / c.width, h / c.height);
        this.focal = [c.fx * scale, c.fy * scale];
        this.principal = [w / 2 + ((c.cx == null ? c.width / 2 : c.cx) - c.width / 2) * scale, h / 2 - ((c.cy == null ? c.height / 2 : c.cy) - c.height / 2) * scale];
      } else {
        const f = h / (2 * Math.tan((Number(c.fov) || 40) * Math.PI / 360));
        this.focal = [f, f]; this.principal = [w / 2, h / 2];
      }
    }

    _viewChanged(userInitiated, reason) {
      if (!this.camera) return;
      if (userInitiated && this.motionScale < 1) {
        if (!this.inMotion) {this.inMotion = true; this.resize();}
        this._deferNativeResolution();
      }
      this._cameraMatrices(); this.sequence++; this._sort(); this._schedule();
      this.onCameraChange({camera: this.getCamera(), userInitiated: !!userInitiated, reason: reason || "setCamera"});
    }

    _deferNativeResolution() {
      clearTimeout(this.motionTimer);
      if (!this.inMotion || this.activePointers) return;
      this.motionTimer = setTimeout(() => {
        this.motionTimer = 0;
        this.inMotion = false;
        this.resize();
      }, 160);
    }

    _sort() {
      if (!this.worker || !this.view || this.sortBusy || this.disposed) return;
      this.sortBusy = true; this.worker.postMessage({view: Array.from(this.view), sequence: this.sequence});
    }

    resetCamera() {
      if (!this.data) return;
      const presets = this.header.cameraPresets || {};
      this.setCamera(presets.front || (Array.isArray(presets) ? presets[0] : null) || {});
    }


    orbit(dx, dy) {
      if (!this.camera || (!dx && !dy)) return;
      const c = this.camera, offset = sub(c.position, c.target);
      function rotate(v, axis, angle) {
        const co = Math.cos(angle), si = Math.sin(angle), along = dot(v, axis), sideways = cross(axis, v);
        return v.map((x, i) => x * co + sideways[i] * si + axis[i] * along * (1 - co));
      }
      const yawed = rotate(offset, c.up, -dx);
      const right = normal(cross(normal(yawed.map(x => -x)), c.up));
      const pitched = rotate(yawed, right, -dy);
      const alignment = Math.abs(dot(normal(pitched), c.up));
      const chosen = alignment < 0.995 ? pitched : yawed;
      c.position = c.target.map((x, i) => x + chosen[i]);
      this._viewChanged(true, "orbit");
    }

    zoom(delta) {
      if (!this.camera) return;
      const c = this.camera, reference = c.referenceDistance;
      const desired = clamp(c.distance * Math.exp(delta), reference * 0.03, reference);
      if (desired === c.distance) return;
      c.position = c.target.map((x, i) => x + (c.position[i] - x) * desired / c.distance);
      c.distance = desired; this._viewChanged(true, "zoom");
    }

    _bindInteractions() {
      const canvas = this.canvas, pointers = new Map(); let previousPinch = 0;
      canvas.style.touchAction = "none";
      if (!canvas.hasAttribute("tabindex")) canvas.tabIndex = 0;
      this._listen(canvas, "pointerdown", e => {
        canvas.focus({preventScroll: true});
        canvas.setPointerCapture(e.pointerId); pointers.set(e.pointerId, [e.clientX, e.clientY]); previousPinch = 0;
        this.activePointers = pointers.size; this._deferNativeResolution();
      });
      this._listen(canvas, "pointermove", e => {
        const last = pointers.get(e.pointerId); if (!last) return;
        const dx = (e.clientX - last[0]) / Math.max(1, canvas.clientWidth), dy = (e.clientY - last[1]) / Math.max(1, canvas.clientHeight);
        pointers.set(e.pointerId, [e.clientX, e.clientY]);
        if (pointers.size > 1) {
          const pair = Array.from(pointers.values()), distance = Math.hypot(pair[0][0] - pair[1][0], pair[0][1] - pair[1][1]);
          if (previousPinch > 0 && distance > 0) this.zoom(Math.log(previousPinch / distance));
          previousPinch = distance;
        } else if (e.shiftKey || e.buttons === 2) return;
        else this.orbit(dx * TAU, dy * Math.PI);
      });
      ["pointerup", "pointercancel", "lostpointercapture"].forEach(name => this._listen(canvas, name, e => {
        if (!pointers.delete(e.pointerId)) return;
        previousPinch = 0; this.activePointers = pointers.size; this._deferNativeResolution();
      }));
      this._listen(canvas, "contextmenu", e => e.preventDefault());
      this._listen(canvas, "wheel", e => {e.preventDefault(); this.zoom(clamp(e.deltaY, -120, 120) * 0.0015);}, {passive: false});
      this._listen(canvas, "keydown", e => {
        const actions = {ArrowLeft: () => this.orbit(-0.08, 0), ArrowRight: () => this.orbit(0.08, 0), ArrowUp: () => this.orbit(0, -0.08), ArrowDown: () => this.orbit(0, 0.08), "+": () => this.zoom(-0.1), "=": () => this.zoom(-0.1), "-": () => this.zoom(0.1), Home: () => this.options.onResetRequest ? this.options.onResetRequest() : this.resetCamera()};
        if (actions[e.key]) {e.preventDefault(); actions[e.key]();}
      });
    }

    resize() {
      if (this.disposed) return;
      const gl = this.gl;
      const source = this.header && this.header.cameraPresets && this.header.cameraPresets.front;
      let w, h;
      if (this.options.renderAtSourceResolution && source && source.width > 0 && source.height > 0) {
        // Preserve the trained camera's pixel scale and field of view. CSS
        // can enlarge/letterbox the canvas without changing image formation.
        w = Math.round(source.width); h = Math.round(source.height);
      } else {
        w = Math.max(1, Math.round((this.canvas.clientWidth || this.canvas.width || 1) * this.pixelRatio));
        h = Math.max(1, Math.round((this.canvas.clientHeight || this.canvas.height || 1) * this.pixelRatio));
        const maxPixels = this.options.maxRenderPixels || 2100000;
        const shrink = Math.min(1, Math.sqrt(maxPixels / (w * h)));
        w = Math.max(1, Math.round(w * shrink)); h = Math.max(1, Math.round(h * shrink));
      }
      if (this.inMotion) {
        w = Math.max(1, Math.round(w * this.motionScale)); h = Math.max(1, Math.round(h * this.motionScale));
      }
      const channels = this.repeatBand ? 1 : 3;
      if (this.targets.length === channels && w === this.canvas.width && h === this.canvas.height) return;
      this.canvas.width = w; this.canvas.height = h;
      this.targets.forEach(target => {gl.deleteFramebuffer(target.fbo); gl.deleteTexture(target.texture);}); this.targets = [];
      for (let i = 0; i < channels; i++) {
        const color = texture(gl, w, h, this.hdrFormat, null), fbo = gl.createFramebuffer();
        gl.bindFramebuffer(gl.FRAMEBUFFER, fbo); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, color, 0);
        if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) throw new Error("Unable to allocate the spectral image buffers. Try a smaller browser window.");
        this.targets.push({texture: color, fbo});
      }
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      // Raster size changes the projection, but not the depth order.
      if (this.camera) {
        this._cameraMatrices();
        this.onCameraChange({camera: this.getCamera(), userInitiated: false, reason: "resize"});
      }
      this._schedule();
    }

    _schedule() {
      if (this.disposed || this.raf) return;
      this.raf = requestAnimationFrame(() => {this.raf = 0; this._render();});
    }

    _render() {
      if (this.disposed) return;
      const gl = this.gl, w = this.canvas.width, h = this.canvas.height;
      gl.viewport(0, 0, w, h);
      if (!this.data || !this.mode || !this.camera || this.sortedSequence < 0) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT); return;
      }
      const start = performance.now(), u = this.splatUniforms;
      gl.disable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE); gl.disable(gl.SCISSOR_TEST);
      gl.useProgram(this.splatProgram); gl.bindVertexArray(this.splatVAO);
      this.dataTextures.forEach((item, i) => {gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, item);});
      ["positions", "covarianceA", "covarianceB", "emissions", "opacities"].forEach((name, i) => gl.uniform1i(u[name], i));
      gl.uniform1i(u.textureWidth, this.textureWidth); gl.uniformMatrix4fv(u.view, false, this.view);
      gl.uniform2f(u.viewport, w, h); gl.uniform2fv(u.focal, this.focal); gl.uniform2fv(u.principal, this.principal);
      // The native kernel rejects z<=0.2 but does not far-clip. The formal TNG
      // camera is almost orthographic and can be farther away than zfar.
      gl.uniform1f(u.nearPlane, this.header.rasterNear == null ? 0.2 : this.header.rasterNear);
      gl.uniform1f(u.covarianceFloor, this.header.covarianceFloor == null ? 0.03 : this.header.covarianceFloor);
      gl.uniform1f(u.supportSigma, this.header.supportSigma || 3);
      gl.uniform1f(u.alphaCutoff, this.header.alphaCutoff || 1 / 255);
      gl.uniform1i(u.antialiasing, this.header.antialiasing ? 1 : 0);
      gl.uniform1i(u.tightBounds, this.inMotion && this.pointCount > 1000000 ? 1 : 0);
      gl.enable(gl.BLEND); gl.blendEquation(gl.FUNC_ADD); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      for (let channel = 0; channel < this.targets.length; channel++) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, this.targets[channel].fbo); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
        gl.uniform1i(u.band, channel); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, this.pointCount);
      }
      gl.disable(gl.BLEND); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.bindVertexArray(this.screenVAO); gl.useProgram(this.displayProgram);
      const d = this.displayUniforms;
      this.targets.forEach((target, i) => {gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, target.texture);});
      gl.uniform1i(d.redImage, 0); gl.uniform1i(d.greenImage, this.repeatBand ? 0 : 1); gl.uniform1i(d.blueImage, this.repeatBand ? 0 : 2);
      gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, this.magmaTexture);
      gl.uniform1i(d.magmaLUT, 3); gl.uniform1i(d.singleBand, this.mode.kind === "single" ? 1 : 0);
      gl.uniform1i(d.validMask, 0); gl.uniform1i(d.useValidMask, 0);
      gl.uniform1f(d.soft, Math.max(1e-30, this.mode.soft / this.hdrScale));
      gl.uniform1f(d.upper, Math.max(1e-30, this.mode.upper / this.hdrScale)); gl.uniform1f(d.exposure, this.mode.exposure);
      gl.drawArrays(gl.TRIANGLES, 0, 3); gl.bindVertexArray(null);
      this.frame++;
      const settled = this.sequence === this.sortedSequence && !this.sortBusy;
      this.onFrame({ready: true, frame: this.frame, sortPending: !settled, renderMs: performance.now() - start, sortMs: this.sortMilliseconds, pointCount: this.pointCount, modeBands: this.mode.bands.slice(), hdrPrecision: this.hdrPrecision});
      if (settled && this.pendingLoad) {
        this.pendingLoad.resolve(true); this.pendingLoad = null;
        this.onStatus({state: "ready", message: "", progress: 1});
      }
    }


    dispose() {
      if (this.disposed) return;
      this.disposed = true; if (this.raf) cancelAnimationFrame(this.raf); this.raf = 0;
      clearTimeout(this.motionTimer);
      this.listeners.forEach(([target, name, callback, options]) => target.removeEventListener(name, callback, options)); this.listeners = [];
      this._dropScene(); const gl = this.gl;
      this.targets.forEach(target => {gl.deleteFramebuffer(target.fbo); gl.deleteTexture(target.texture);}); this.targets = [];
      gl.deleteBuffer(this.quadBuffer); gl.deleteBuffer(this.indexBuffer); gl.deleteVertexArray(this.splatVAO); gl.deleteVertexArray(this.screenVAO);
      gl.deleteProgram(this.splatProgram); gl.deleteProgram(this.displayProgram);
      gl.deleteTexture(this.magmaTexture);
    }
  }

  global.GalaxyRenderer = GalaxyRenderer;
})(window);
