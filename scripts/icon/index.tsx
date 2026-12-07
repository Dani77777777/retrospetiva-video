// Ícone da app (1024×1024), desenhado com o Remotion. Gerado por scripts/make-icon.mjs → build/icon.png.
import { AbsoluteFill, Composition, Img, registerRoot } from 'remotion'

function Icon({ logo }: { logo: string }) {
  return (
    <AbsoluteFill style={{ alignItems: 'center', justifyContent: 'center', background: 'transparent' }}>
      {/* quadrado de cantos redondos, com margem (como os ícones do Mac) */}
      <div style={{
        position: 'relative', width: 824, height: 824, borderRadius: 185, overflow: 'hidden',
        background: 'radial-gradient(70% 55% at 50% 0%, rgba(250,204,21,0.45), transparent 70%), linear-gradient(180deg, #1e3a8a, #0b1433)',
        boxShadow: 'inset 0 0 0 6px rgba(255,255,255,0.08)',
        display: 'flex', alignItems: 'center', justifyContent: 'center',
      }}>
        <Img src={logo} style={{ width: 520, height: 520, objectFit: 'contain', marginTop: -40, filter: 'drop-shadow(0 18px 40px rgba(0,0,0,0.45))' }} />
        {/* botão "play" dourado: é um vídeo */}
        <div style={{
          position: 'absolute', right: 70, bottom: 70, width: 230, height: 230, borderRadius: 999,
          background: 'linear-gradient(180deg, #fde68a, #f59e0b)', boxShadow: '0 14px 40px rgba(0,0,0,0.45), inset 0 4px 0 rgba(255,255,255,0.6)',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
        }}>
          <svg width={110} height={110} viewBox="0 0 10 10" style={{ marginLeft: 14 }}>
            <path d="M1 0.6 L9.4 5 L1 9.4 Z" fill="#0b1433" strokeLinejoin="round" stroke="#0b1433" strokeWidth={0.6} />
          </svg>
        </div>
      </div>
    </AbsoluteFill>
  )
}

registerRoot(() => (
  <Composition id="Icone" component={Icon} width={1024} height={1024} fps={30} durationInFrames={1} defaultProps={{ logo: '' }} />
))
