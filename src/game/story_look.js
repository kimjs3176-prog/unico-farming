// 시험용 '동화풍 색감' 화면 패스 — 주소에 ?look=story 를 붙였을 때만 (후처리가 켜진 보통·높음 화질).
// 색 보정(grade) 다음, SMAA 앞에 들어가 화면 공간(sRGB) 색을 바꾼다. 패스 하나, 텍스처 없음.
//  1) 파스텔: 검정을 따뜻한 라벤더 갈색으로 들어 올리고 흰색은 크림으로 → 그림자가 먹물이 아니라 물감처럼
//  2) 채도: 너무 쨍한 색(형광 풀빛·원색)만 눌러 수채 물감 범위로, 흐린 색은 조금 살림
//  3) 풀빛을 노란 연두 쪽으로 (그림책 들판)
//  4) 색 먹선: 밝기 경계(소벨)에 그 자리 색을 어둡게 한 선을 옅게 → 손으로 그린 테두리
//  5) 종이: 고운 결 + 넓은 물 얼룩 (밝기만 ±몇 %)
import * as THREE from 'three';

export const STORY_LOOK = { lift: 0.09, cream: 0.15, chromaCap: 0.5, greenWarm: 0.07, ink: 0.5, paper: 0.028, wash: 0.06, airy: 0.82 }; // 12-04 '더 진하게'

export const StoryLookShader = {
  uniforms: {
    tDiffuse: { value: null },
    res: { value: new THREE.Vector2(1, 1) },
    lift: { value: STORY_LOOK.lift }, cream: { value: STORY_LOOK.cream }, chromaCap: { value: STORY_LOOK.chromaCap },
    greenWarm: { value: STORY_LOOK.greenWarm }, ink: { value: STORY_LOOK.ink }, paper: { value: STORY_LOOK.paper }, wash: { value: STORY_LOOK.wash }, airy: { value: STORY_LOOK.airy },
  },
  vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: `uniform sampler2D tDiffuse; uniform vec2 res; uniform float lift, cream, chromaCap, greenWarm, ink, paper, wash, airy; varying vec2 vUv;
    float L(vec3 c){ return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
    float h(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
    float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
      return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
    void main(){
      vec3 c = texture2D(tDiffuse, vUv).rgb;
      // 4) 색 먹선 (원래 색의 밝기 경계, 1.5px)
      vec2 d = 1.5 / res;
      float tl = L(texture2D(tDiffuse, vUv + d * vec2(-1, 1)).rgb), t = L(texture2D(tDiffuse, vUv + d * vec2(0, 1)).rgb), tr = L(texture2D(tDiffuse, vUv + d * vec2(1, 1)).rgb);
      float l0 = L(texture2D(tDiffuse, vUv + d * vec2(-1, 0)).rgb), r0 = L(texture2D(tDiffuse, vUv + d * vec2(1, 0)).rgb);
      float bl = L(texture2D(tDiffuse, vUv + d * vec2(-1, -1)).rgb), b = L(texture2D(tDiffuse, vUv + d * vec2(0, -1)).rgb), br = L(texture2D(tDiffuse, vUv + d * vec2(1, -1)).rgb);
      float gx = (tr + 2.0 * r0 + br) - (tl + 2.0 * l0 + bl), gy = (tl + 2.0 * t + tr) - (bl + 2.0 * b + br);
      float edge = smoothstep(0.18, 0.5, sqrt(gx * gx + gy * gy)); // 풀잎 같은 잔 경계는 빼고 큰 윤곽만
      // 2) 쨍한 색만 누름
      float l = L(c), mx = max(c.r, max(c.g, c.b)), mn = min(c.r, min(c.g, c.b)), chroma = mx - mn;
      float s = chroma > chromaCap ? mix(1.0, chromaCap / chroma, 0.35) : 1.12;
      c = mix(vec3(l), c, s);
      // 3) 풀빛 → 노란 연두
      float g = clamp((c.g - max(c.r, c.b)) * 4.0, 0.0, 1.0);
      c += vec3(greenWarm, greenWarm * 0.3, -greenWarm * 0.6) * g;
      // 1) 파스텔: 감마로 중간 밝기를 들어 공기처럼 밝게, 검정 → 따뜻한 라벤더 갈색, 흰색 → 크림
      c = pow(c, vec3(airy));
      c = mix(vec3(0.16, 0.18, 0.38), vec3(0.5, 0.38, 0.5), smoothstep(0.05, 0.4, l)) * lift + c * (1.0 - lift); // 어두운 곳은 남색(그림책 밤), 밝은 곳은 라벤더 — 밤이 뿌옇게 뜨지 않게
      c += vec3(0.045, 0.022, -0.02) * smoothstep(0.3, 0.8, l); // 햇살 같은 따뜻함
      c = mix(c, vec3(1.0, 0.95, 0.86), cream * smoothstep(0.55, 1.0, l));
      c = mix(c, c * vec3(0.58, 0.46, 0.5), edge * ink);
      // 5) 종이 결 + 물 얼룩
      vec2 px = vUv * res;
      float grain = vn(px * 0.9) * 0.6 + vn(px * 0.23) * 0.4;
      float blot = vn(vUv * vec2(res.x / res.y, 1.0) * 5.0);
      c *= 1.0 - paper + paper * 2.0 * grain;
      c *= 1.0 - wash * (blot - 0.5);
      gl_FragColor = vec4(clamp(c, 0.0, 1.0), 1.0);
    }`,
};

/** 주소에 ?look=story 가 있으면 true (시험용) */
export function storyLookWanted() {
  return typeof location !== 'undefined' && new URLSearchParams(location.search).get('look') === 'story';
}
