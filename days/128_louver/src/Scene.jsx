// Day 128 — 溝の壁を、前に浮かぶ光の輪で照らす。光は Blender Cycles で焼いた2状態（a/b）を混ぜるだけ（ライト0灯）
import { useEffect, useMemo, useRef, useState } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js'
import { applyBaked } from './baked.js'

const BASE = import.meta.env.BASE_URL
const params = new URLSearchParams(location.search)

// 焼いた光（HDR・線形）を画面の明るさへ：露出 → 肩の柔らかいトーン曲線
const TONE = {
  uExp: { value: Number(params.get('exp') ?? 0.74) },
  uPow: { value: Number(params.get('pow') ?? 1.25) },
  uBlack: { value: Number(params.get('black') ?? 0.006) },
  // 溝付きの乳白板：背面から入った光が、溝ごとに薄（段の直後）→厚へ変わる板を通って吸収される
  uRib: { value: Number(params.get('rib') ?? 1) },          // 1 = 吸収を掛ける（平らな板を焼いたとき）
  uPer: { value: 0.226 },                                    // 溝の間隔（ref 22.6 px）
  uSig: { value: Number(params.get('sig') ?? 0.2) },        // 段の直後→次の段の前で exp(-sig) まで落ちる
  uEdge: { value: Number(params.get('edge') ?? 0.0) },
  // 暗いところに届くのは板の中で何度も散った光＝向きを持たないので、溝の厚みの差が効きにくい
  uRibMin: { value: Number(params.get('rmin') ?? 0.2) },
  uLo: { value: Number(params.get('lo') ?? 0.02) },
  uHi: { value: Number(params.get('hi') ?? 0.25) },
  // 溝の板はプリズム：背後の光の輪の像を、溝の中の位置 f に比例して溝の横断方向へずらす（R・G・B で量を変える＝分散）
  uShift: { value: Number(params.get('shift') ?? 0) },   // ずれの幅（1 = 100 px）
  uDisp: { value: Number(params.get('disp') ?? 0.08) },
  uDesat: { value: Number(params.get('desat') ?? 0.25) },
  uDLo: { value: Number(params.get('dlo') ?? 0.08) },
  uDHi: { value: Number(params.get('dhi') ?? 0.4) },
  uWarm: { value: Number(params.get('warm') ?? 1.6) },
  uLift: { value: Number(params.get('lift') ?? 0.004) },
  // 段の縁：板の切り口が光を拾う細い照り（段の直後）と、段の手前の庇の影（段の直前）。色は帯の側で水色／桃に割れる
  uGlint: { value: Number(params.get('glint') ?? 0.3) },
  uGW: { value: Number(params.get('gw') ?? 1.2) },          // 照りの幅（px）
  uLip: { value: Number(params.get('lip') ?? 0) },
  uLW: { value: Number(params.get('lw') ?? 1.5) },          // 影の幅（px）
  uFr: { value: Number(params.get('fr') ?? 0.4) },          // 照りの色のにじみ
  // 白く飛ぶ芯の縁を立てる（肩を硬く）
  uAlong: { value: Number(params.get('along') ?? 0) },     // 溝に沿う向きのずれ（歯を長くする）
  uRad: { value: Number(params.get('rad') ?? 0.35) },         // 放射方向のずれ
  uRC: { value: new THREE.Vector2(Number(params.get('rcx') ?? 0), Number(params.get('rcy') ?? 0)) },
  uSat: { value: Number(params.get('sat') ?? 1.0) },
  uCool: { value: Number(params.get('cool') ?? 0.05) },
  uOut: { value: Number(params.get('out') ?? 0.2) },
  uHard: { value: Number(params.get('hard') ?? 0) },
  uLmScale: { value: new THREE.Vector2(0.99 / 15.2, -0.99 / 9.8) },   // 🔴 glTF は V を反転して書き出す（v 増＝世界の y 減）      // 段の縁の照り（板の切り口が光を拾う）
}
const toneGLSL = /* glsl */ `
  {
    // 露出 → 黒の持ち上がり（遠い照り返し）を引く → 冪で中間を沈める
    if ( uRib > 0.5 ) {
      float u = ( vWPos.x + vWPos.y ) * 0.70710678 / uPer;
      float f = fract( u );
      float aa = fwidth( u ) * 1.5;
      // 厚みの吸収（段の直後 f=0 が最も薄い）。段の際だけ fwidth でなめらかにつなぐ
      float tr = exp( -uSig * f );
      float tr1 = exp( -uSig );
      tr = mix( tr1, tr, smoothstep( 0.0, aa, f ) );
      tr *= 1.0 + uEdge * exp( -f * 28.0 );
      float lumE = dot( gl_FragColor.rgb, vec3( 0.2126, 0.7152, 0.0722 ) ) * uExp;
      tr = mix( 1.0, tr, mix( uRibMin, 1.0, smoothstep( uLo, uHi, lumE ) ) );
      tr /= mix( 1.0, 0.68, mix( uRibMin, 1.0, smoothstep( uLo, uHi, lumE ) ) );   // 平均の明るさは吸収の強さで変えない
      gl_FragColor.rgb *= tr;
    }
    vec3 c = max( gl_FragColor.rgb * uExp - uBlack, 0.0 ) / ( 1.0 - uBlack );
    c = pow( c, vec3( uPow ) );
    // 暗部に届くのは板の中で何度も散った光＝色が混ざって中性になる。色の分かれは明るい帯の近くだけ
    float lc = dot( c, vec3( 0.2126, 0.7152, 0.0722 ) );
    // 寒色に寄った暗部だけ中性へ（帯の外の暖色の裾は残す）
    float kc = smoothstep( 0.0, 0.1, ( c.b - c.r ) / ( lc + 0.01 ) );
    c = mix( vec3( lc ), c, mix( 1.0, mix( uDesat, 1.0, smoothstep( uDLo, uDHi, lc ) ), kc ) );
    // 帯の外の暖色：白い芯の外で、焼いた琥珀を強める（再現元は白のすぐ外が桃・砂色）
    float kw = smoothstep( 0.0, 0.1, ( c.r - c.b ) / ( lc + 0.01 ) ) * smoothstep( 0.12, 0.45, lc ) * ( 1.0 - smoothstep( 0.75, 0.98, lc ) );
    c *= mix( vec3( 1.0 ), vec3( 1.02, 1.0, 0.86 ), kw );
    c = max( vec3( lc ) + ( c - vec3( lc ) ) * mix( 1.0, uWarm, kw ), 0.0 );
    c = mix( c, c * vec3( 1.0, 0.97, 0.93 ) + vec3( uLift ), 1.0 - smoothstep( 0.0, 0.06, lc ) );
    if ( uRib > 0.5 ) {
      float u2 = ( vWPos.x + vWPos.y ) * 0.70710678 / uPer;
      float f2 = fract( u2 );
      float px = fwidth( u2 );                  // 1 px あたりの f
      float lc2 = dot( c, vec3( 0.2126, 0.7152, 0.0722 ) );
      // 庇の影：段の直前 uLW px を暗く（明るいところほど目立つ）
      float lip = smoothstep( 1.0 - uLW * px, 1.0 - 0.2 * px, f2 );
      // 照り：段の直後 uGW px。中間の明るさで最も強い（白の芯の中では見えず、暗部では光が無い）
      float gl = 1.0 - smoothstep( 0.0, uGW * px, f2 );
      float mid = smoothstep( 0.03, 0.25, lc2 ) * ( 1.0 - smoothstep( 0.8, 1.0, lc2 ) );
      vec3 hue = ( c + 0.002 ) / ( lc2 + 0.002 );
      vec3 gcol = mix( vec3( 1.0 ), hue * hue, uFr );
      c = c * ( 1.0 - uLip * lip * ( 0.4 + 0.6 * mid ) ) + uGlint * gl * mid * gcol * ( 0.25 + lc2 );
      // 帯の両縁の色（桃・水色）を澄ませる：中間の明るさだけ彩度を上げる
      float lc3 = dot( c, vec3( 0.2126, 0.7152, 0.0722 ) );
      c = max( vec3( lc3 ) + ( c - vec3( lc3 ) ) * mix( 1.0, uSat, smoothstep( 0.12, 0.35, lc3 ) * ( 1.0 - smoothstep( 0.8, 0.97, lc3 ) ) ), 0.0 );
      // 帯の外の暗い暖色：桃灰に濁らないよう、青を引いて少し持ち上げる（ref x50 90,83,77）
      float kwo = smoothstep( 0.0, 0.06, ( c.r - c.b ) / ( lc3 + 0.01 ) ) * smoothstep( 0.02, 0.08, lc3 ) * ( 1.0 - smoothstep( 0.3, 0.6, lc3 ) );
      c *= mix( vec3( 1.0 ), vec3( 1.0 + uOut, 1.0 + uOut * 0.95, 1.0 + uOut * 0.6 ), kwo );
      // 水色を藤寄りの青へ（ref の内縁 182,209,232＝緑より青が上）
      float kcool = smoothstep( 0.0, 0.08, ( c.b - c.r ) / ( lc3 + 0.01 ) );
      c *= mix( vec3( 1.0 ), vec3( 0.97, 0.96, 1.0 + uCool ), kcool );
      // 芯の肩を硬く
      vec3 h = smoothstep( 0.0, 1.0, clamp( ( c - 0.35 ) / 0.6, 0.0, 1.0 ) ) * 0.65 + 0.35;
      c = mix( c, mix( c, h, step( 0.35, c ) ), uHard );
    }
    gl_FragColor.rgb = c;
  }
`

export default function Scene({ onReady }) {
  const [root, setRoot] = useState(null)
  const baked = useRef(null)
  const { gl } = useThree()

  useEffect(() => {
    let dead = false
    ;(async () => {
      const manifest = await (await fetch(`${BASE}lm/manifest.json`)).json()
      const gltf = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(`${BASE}scene.glb`)
      if (dead) return
      const b = applyBaked(gltf.scene, manifest, { base: BASE, envIntensity: 0 })
      for (const m of b.materials) {
        const prev = m.onBeforeCompile
        m.onBeforeCompile = (sh, r) => {
          prev(sh, r)
          Object.assign(sh.uniforms, TONE)
          sh.vertexShader = sh.vertexShader
            .replace('#include <common>', '#include <common>\nvarying vec3 vWPos;')
            .replace('#include <project_vertex>', '#include <project_vertex>\nvWPos = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;')
          // 焼いた光の読み出しを、溝のプリズムでずらした3回の読みに差し替える
          sh.fragmentShader = sh.fragmentShader.replace(
            'vec4 lightMapTexel = mix( texture2D( lmA, vLightMapUv ), texture2D( lmB, vLightMapUv ), uMix ) * uGain;',
            `float uR = ( vWPos.x + vWPos.y ) * 0.70710678 / uPer;
            float fR = fract( uR );
            // 輪の像は放射方向にずれる（左の帯と右の帯でずれの向きが逆＝ref を4か所で測った）
            vec2 rHat = normalize( vWPos.xy - uRC + 1e-4 );
            vec2 dU = ( vec2( 0.70710678 ) * uShift + vec2( 0.70710678, -0.70710678 ) * uAlong + rHat * uRad ) * uLmScale * ( 0.5 - fR );
            vec3 lmRGB;
            // 🔴 fract の段で UV の微分が跳ねてミップが粗い段に落ち、段ごとに灰の細線が出る → 段の無い元の UV の微分で読む
            vec2 gx = dFdx( vLightMapUv ), gy = dFdy( vLightMapUv );
            lmRGB.r = mix( textureGrad( lmA, vLightMapUv + dU * ( 1.0 - uDisp ), gx, gy ).r, textureGrad( lmB, vLightMapUv + dU * ( 1.0 - uDisp ), gx, gy ).r, uMix );
            lmRGB.g = mix( textureGrad( lmA, vLightMapUv + dU, gx, gy ).g, textureGrad( lmB, vLightMapUv + dU, gx, gy ).g, uMix );
            lmRGB.b = mix( textureGrad( lmA, vLightMapUv + dU * ( 1.0 + uDisp ), gx, gy ).b, textureGrad( lmB, vLightMapUv + dU * ( 1.0 + uDisp ), gx, gy ).b, uMix );
            vec4 lightMapTexel = vec4( lmRGB, 1.0 ) * uGain;`)
          sh.fragmentShader = sh.fragmentShader
            .replace('#include <common>', '#include <common>\nuniform float uExp;\nuniform float uPow;\nuniform float uBlack;\nuniform float uRib;\nuniform float uPer;\nuniform float uSig;\nuniform float uEdge;\nuniform float uRibMin;\nuniform float uLo;\nuniform float uHi;\nuniform float uShift;\nuniform float uDisp;\nuniform vec2 uLmScale;\nuniform float uDesat;\nuniform float uDLo;\nuniform float uDHi;\nuniform float uWarm;\nuniform float uLift;\nuniform float uGlint;\nuniform float uGW;\nuniform float uLip;\nuniform float uLW;\nuniform float uFr;\nuniform float uHard;\nuniform float uAlong;\nuniform float uRad;\nuniform float uSat;\nuniform float uCool;\nuniform float uOut;\nuniform vec2 uRC;\nvarying vec3 vWPos;')
            .replace('#include <tonemapping_fragment>', toneGLSL + '\n#include <tonemapping_fragment>')
        }
        m.roughness = 1; m.metalness = 0
      }
      baked.current = b
      setRoot(gltf.scene)
    })()
    return () => { dead = true }
  }, [])

  useEffect(() => { if (root) requestAnimationFrame(() => requestAnimationFrame(() => onReady?.())) }, [root])

  const t0 = useMemo(() => performance.now(), [])
  useFrame(() => {
    const b = baked.current
    if (!b) return
    const t = params.has('t') ? Number(params.get('t')) : (performance.now() - t0) / 1000
    // 輪がゆっくり寄っては戻る（2つの焼きの間を行き来）
    b.blend('a', 'b', 0.5 - 0.5 * Math.cos(t * 0.35))
  })

  return root ? <primitive object={root} /> : null
}
