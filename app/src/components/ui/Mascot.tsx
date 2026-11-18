/**
 * 「小阅」：内联 SVG 吉祥物（戴圆眼镜的猫头鹰批改助手）。
 * 纯矢量绘制、无网络依赖，任何环境都能稳定渲染；
 * 动效全部由 index.css 的 mascot-* 关键帧驱动并尊重 prefers-reduced-motion。
 * 姿态：idle 陪伴 · work 批改中 · sleep 空态 · wait 等待复核 · cheer 庆祝。
 */
export type MascotPose = 'idle' | 'work' | 'sleep' | 'cheer' | 'wait'

const INK = '#475569'
const BODY = '#f1f5f9'
const WING = '#e2e8f0'

export default function Mascot({ pose = 'idle', className = '' }: { pose?: MascotPose; className?: string }) {
  const sleeping = pose === 'sleep'
  const cheering = pose === 'cheer'
  const holding = pose === 'work' || pose === 'wait'
  return (
    <svg viewBox="0 0 120 120" role="img" aria-label="AI 批改助手小阅" className={`mascot-figure select-none ${className}`}>
      <g className={sleeping ? 'mascot-breathe' : cheering ? 'mascot-hop' : 'mascot-bob'}>
        {/* 耳羽 */}
        <path d="M41 52 L36 24 L53 47 Z" fill={BODY} stroke={INK} strokeWidth="2.5" strokeLinejoin="round" />
        <path d="M79 52 L84 24 L67 47 Z" fill={BODY} stroke={INK} strokeWidth="2.5" strokeLinejoin="round" />
        {/* 身体与腹部 */}
        <ellipse cx="60" cy="74" rx="32" ry="28" fill={BODY} stroke={INK} strokeWidth="2.5" />
        <ellipse cx="60" cy="83" rx="17" ry="13" fill="#ffffff" stroke={WING} strokeWidth="2" />
        {/* 翅膀 */}
        {cheering ? (
          <>
            <path d="M30 62 Q14 54 12 40 Q25 48 35 57" fill={WING} stroke={INK} strokeWidth="2.5" strokeLinejoin="round" />
            <path d="M90 62 Q106 54 108 40 Q95 48 85 57" fill={WING} stroke={INK} strokeWidth="2.5" strokeLinejoin="round" />
          </>
        ) : (
          <>
            <path d="M29 64 Q20 74 28 86" fill={WING} stroke={INK} strokeWidth="2.5" strokeLinecap="round" />
            <path d="M91 64 Q100 74 92 86" fill={WING} stroke={INK} strokeWidth="2.5" strokeLinecap="round" />
          </>
        )}
        {/* 眼睛：睡觉/欢呼为闭眼弧线，其余为圆眼镜 + 会眨的瞳孔 */}
        <g className={sleeping || cheering ? undefined : 'mascot-eyes'}>
          {sleeping ? (
            <path d="M42 57 Q48 62 54 57 M66 57 Q72 62 78 57" fill="none" stroke={INK} strokeWidth="2.5" strokeLinecap="round" />
          ) : cheering ? (
            <path d="M42 58 Q48 52 54 58 M66 58 Q72 52 78 58" fill="none" stroke={INK} strokeWidth="2.5" strokeLinecap="round" />
          ) : (
            <>
              <circle cx="47" cy="56" r="11" fill="#ffffff" stroke={INK} strokeWidth="2.5" />
              <circle cx="73" cy="56" r="11" fill="#ffffff" stroke={INK} strokeWidth="2.5" />
              <path d="M58 56 h4" stroke={INK} strokeWidth="2.5" strokeLinecap="round" />
              <circle cx="47" cy="57" r="3.8" fill="#1e293b" />
              <circle cx="73" cy="57" r="3.8" fill="#1e293b" />
              <circle cx="48.5" cy="55.5" r="1.1" fill="#ffffff" />
              <circle cx="74.5" cy="55.5" r="1.1" fill="#ffffff" />
            </>
          )}
        </g>
        {/* 喙 */}
        <path d="M56 66 L64 66 L60 73 Z" fill="#fbbf24" stroke={INK} strokeWidth="2" strokeLinejoin="round" />
        {/* 围巾 */}
        <path d="M47 91 Q60 98 73 91" fill="none" stroke="#b2556e" strokeWidth="5" strokeLinecap="round" />
        <path d="M71 94 L75 101" stroke="#b2556e" strokeWidth="5" strokeLinecap="round" />
        {/* 爪子 */}
        <path d="M50 102 v5 m-4 0 h8 M70 102 v5 m-4 0 h8" fill="none" stroke={INK} strokeWidth="2.5" strokeLinecap="round" />
        {/* 红笔：work 时轻点（批改节奏），wait 时静握 */}
        {holding && (
          <g className={pose === 'work' ? 'mascot-tap' : undefined}>
            <g transform="rotate(32 92 68)">
              <rect x="89" y="49" width="7" height="4" rx="1" fill={WING} stroke={INK} strokeWidth="1.8" strokeLinejoin="round" />
              <rect x="89" y="53" width="7" height="15" fill="#f87171" stroke={INK} strokeWidth="1.8" strokeLinejoin="round" />
              <path d="M89 68 L96 68 L92.5 75 Z" fill="#fde68a" stroke={INK} strokeWidth="1.8" strokeLinejoin="round" />
              <path d="M91 71.5 L94 71.5 L92.5 75 Z" fill={INK} />
            </g>
          </g>
        )}
        {/* 睡眠 z z z */}
        {sleeping && (
          <g fill="#94a3b8" fontWeight="700">
            <text x="92" y="40" fontSize="15" className="mascot-z">z</text>
            <text x="101" y="30" fontSize="12" className="mascot-z" style={{ animationDelay: '1s' }}>z</text>
            <text x="108" y="21" fontSize="9" className="mascot-z" style={{ animationDelay: '2s' }}>z</text>
          </g>
        )}
        {/* 庆祝彩点 */}
        {cheering && (
          <g>
            <circle cx="20" cy="26" r="3" fill="#93b4f5" className="mascot-sparkle" />
            <circle cx="38" cy="16" r="2.5" fill="#f6c453" className="mascot-sparkle" style={{ animationDelay: '.3s' }} />
            <circle cx="62" cy="10" r="3" fill="#86d7c3" className="mascot-sparkle" style={{ animationDelay: '.6s' }} />
            <circle cx="86" cy="16" r="2.5" fill="#f19bb0" className="mascot-sparkle" style={{ animationDelay: '.9s' }} />
            <circle cx="102" cy="28" r="3" fill="#93b4f5" className="mascot-sparkle" style={{ animationDelay: '1.2s' }} />
            <rect x="50" y="20" width="5" height="5" rx="1" fill="#f6c453" className="mascot-sparkle" style={{ animationDelay: '.45s' }} transform="rotate(24 52 22)" />
            <rect x="76" y="24" width="5" height="5" rx="1" fill="#86d7c3" className="mascot-sparkle" style={{ animationDelay: '.75s' }} transform="rotate(-18 78 26)" />
          </g>
        )}
      </g>
    </svg>
  )
}
