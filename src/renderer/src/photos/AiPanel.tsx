import { useCallback, useEffect, useState } from 'react'
import {
  CLOUD_PROVIDERS, DEFAULT_AI_CONFIG, PROVIDER_INFO,
  type AiConfig, type AiProvider, type CloudProvider,
} from '../../../shared/photos/ai'

export type AiChoice = { provider: AiProvider; model: string; cloud: boolean; service: string }

type OllamaState = { checking: boolean; running: boolean; models: string[]; others: string[] }

/** Estado da IA: nível escolhido, Ollama, chaves e modelos. `choice` = pronto a avaliar. */
export function useAiSettings() {
  const [config, setConfig] = useState<AiConfig>(DEFAULT_AI_CONFIG)
  const [keys, setKeys] = useState<Record<CloudProvider, boolean>>({ anthropic: false, gemini: false, openai: false })
  const [ollama, setOllama] = useState<OllamaState>({ checking: true, running: false, models: [], others: [] })
  const [cloudModels, setCloudModels] = useState<Partial<Record<CloudProvider, string[]>>>({})
  const [cloudError, setCloudError] = useState<string | null>(null)

  const checkOllama = useCallback(async () => {
    setOllama((o) => ({ ...o, checking: true }))
    const r = await window.api.ai.ollama()
    setOllama({ checking: false, ...r })
  }, [])

  const loadModels = useCallback(async (p: CloudProvider) => {
    setCloudError(null)
    const r = await window.api.ai.models(p)
    if (r.ok) {
      setCloudModels((m) => ({ ...m, [p]: r.models }))
      setConfig((c) => {
        if (c.models[p] && r.models.includes(c.models[p]!)) return c
        const model = r.suggested ?? r.models[0]
        void window.api.ai.setConfig({ models: { [p]: model } })
        return { ...c, models: { ...c.models, [p]: model } }
      })
    } else {
      setCloudError(r.message)
    }
  }, [])

  useEffect(() => {
    void window.api.ai.getConfig().then(setConfig)
    void window.api.ai.keys().then(setKeys)
    void checkOllama()
  }, [checkOllama])

  // Modelos do serviço na nuvem escolhido (lista da própria conta).
  useEffect(() => {
    if (config.level === 'nuvem' && keys[config.cloud] && !cloudModels[config.cloud]) void loadModels(config.cloud)
  }, [config.level, config.cloud, keys, cloudModels, loadModels])

  // Ollama: se o modelo guardado já não existir, usa o primeiro.
  useEffect(() => {
    if (!ollama.models.length) return
    if (!config.models.ollama || !ollama.models.includes(config.models.ollama)) {
      const model = ollama.models[0]
      setConfig((c) => ({ ...c, models: { ...c.models, ollama: model } }))
      void window.api.ai.setConfig({ models: { ollama: model } })
    }
  }, [ollama.models, config.models.ollama])

  const patch = useCallback((p: Partial<AiConfig>) => {
    setConfig((c) => ({ ...c, ...p, models: { ...c.models, ...(p.models ?? {}) } }))
    void window.api.ai.setConfig(p)
  }, [])

  let choice: AiChoice | null = null
  if (config.level === 'local' && ollama.running && config.models.ollama && ollama.models.includes(config.models.ollama)) {
    choice = { provider: 'ollama', model: config.models.ollama, cloud: false, service: PROVIDER_INFO.ollama.service }
  } else if (config.level === 'nuvem' && keys[config.cloud] && config.models[config.cloud] && cloudModels[config.cloud]?.includes(config.models[config.cloud]!)) {
    choice = { provider: config.cloud, model: config.models[config.cloud]!, cloud: true, service: PROVIDER_INFO[config.cloud].service }
  }

  return { config, patch, keys, setKeys, ollama, checkOllama, cloudModels, setCloudModels, cloudError, setCloudError, loadModels, choice }
}

export type AiSettings = ReturnType<typeof useAiSettings>

/** Escolha do nível da seleção automática (vai na barra lateral da revisão). */
export function AiPanel({ ai, disabled }: { ai: AiSettings; disabled?: boolean }) {
  const { config, patch, ollama } = ai
  const ollamaOk = ollama.running && ollama.models.length > 0
  return (
    <div className="ai-panel">
      <label className={`ai-level ${config.level === 'basico' ? 'on' : ''}`}>
        <input type="radio" name="ai-level" checked={config.level === 'basico'} disabled={disabled} onChange={() => patch({ level: 'basico' })} />
        <span><strong>Básica</strong><span className="ai-sub">Sem IA. Tudo neste computador.</span></span>
      </label>
      <label className={`ai-level ${config.level === 'local' ? 'on' : ''} ${!ollamaOk ? 'off' : ''}`}>
        <input type="radio" name="ai-level" checked={config.level === 'local'} disabled={disabled || !ollamaOk} onChange={() => patch({ level: 'local' })} />
        <span><strong>IA local (Ollama)</strong><span className="ai-sub">A IA corre neste computador. As fotos não saem daqui.</span></span>
      </label>
      {(config.level === 'local' || !ollamaOk) && <OllamaBox ai={ai} />}
      <label className={`ai-level ${config.level === 'nuvem' ? 'on' : ''}`}>
        <input type="radio" name="ai-level" checked={config.level === 'nuvem'} disabled={disabled} onChange={() => patch({ level: 'nuvem' })} />
        <span><strong>IA na nuvem</strong><span className="ai-sub">Claude, Gemini ou ChatGPT, com a tua chave. As fotos são enviadas (só depois de confirmares).</span></span>
      </label>
      {config.level === 'nuvem' && <CloudBox ai={ai} disabled={disabled} />}
    </div>
  )
}

function OllamaBox({ ai }: { ai: AiSettings }) {
  const { ollama, config, patch, checkOllama } = ai
  const open = () => void window.api.openExternal('https://ollama.com')
  if (ollama.checking) return <p className="ai-box muted small">A procurar o Ollama…</p>
  if (!ollama.running) {
    return (
      <div className="ai-box small">
        <p>O Ollama não está aberto neste computador. É um programa grátis que corre a IA no próprio computador (precisa de um computador com bastante memória).</p>
        <p>A app não instala nada: se o quiseres usar, instala-o tu a partir de <button type="button" className="link" onClick={open}>ollama.com</button>, descarrega um modelo que veja fotos (por exemplo <code>gemma3</code> ou <code>llava</code>) e abre-o.</p>
        <button type="button" className="btn ghost small" onClick={() => void checkOllama()}>Verificar outra vez</button>
      </div>
    )
  }
  if (!ollama.models.length) {
    return (
      <div className="ai-box small">
        <p>O Ollama está aberto, mas não tem nenhum modelo que veja fotos{ollama.others.length ? ` (tem ${ollama.others.join(', ')})` : ''}.</p>
        <p>No Ollama, descarrega um modelo de visão (por exemplo <code>gemma3</code> ou <code>llava</code>) e carrega em "Verificar outra vez". Mais informação em <button type="button" className="link" onClick={open}>ollama.com</button>.</p>
        <button type="button" className="btn ghost small" onClick={() => void checkOllama()}>Verificar outra vez</button>
      </div>
    )
  }
  return (
    <div className="ai-box small">
      <label>Modelo
        <select value={config.models.ollama ?? ''} onChange={(e) => patch({ models: { ollama: e.target.value } })}>
          {ollama.models.map((m) => <option key={m} value={m}>{m}</option>)}
        </select>
      </label>
      <p className="muted">Num computador sem placa gráfica, cada foto pode demorar um minuto ou mais.</p>
    </div>
  )
}

function CloudBox({ ai, disabled }: { ai: AiSettings; disabled?: boolean }) {
  const { config, patch, keys, setKeys, cloudModels, setCloudModels, cloudError, setCloudError, loadModels } = ai
  const p = config.cloud
  const info = PROVIDER_INFO[p]
  const [keyInput, setKeyInput] = useState('')
  const [busy, setBusy] = useState(false)

  const saveKey = async () => {
    setBusy(true)
    setCloudError(null)
    const r = await window.api.ai.setKey(p, keyInput)
    setBusy(false)
    if (r.ok) {
      setKeyInput('')
      setKeys((k) => ({ ...k, [p]: true }))
      setCloudModels((m) => ({ ...m, [p]: r.models }))
      if (!config.models[p] || !r.models.includes(config.models[p]!)) patch({ models: { [p]: r.suggested ?? r.models[0] } })
    } else {
      setCloudError(r.message)
    }
  }
  const removeKey = async () => {
    await window.api.ai.removeKey(p)
    setKeys((k) => ({ ...k, [p]: false }))
    setCloudModels((m) => ({ ...m, [p]: undefined }))
  }
  const models = cloudModels[p]

  return (
    <div className="ai-box small">
      <label>Serviço
        <select value={p} disabled={disabled} onChange={(e) => { setCloudError(null); patch({ cloud: e.target.value as CloudProvider }) }}>
          {CLOUD_PROVIDERS.map((x) => <option key={x} value={x}>{PROVIDER_INFO[x].label}{keys[x] ? ' ✓' : ''}</option>)}
        </select>
      </label>
      {keys[p] ? (
        <>
          <div className="row between"><span className="ok-text">Chave guardada ✓</span><button type="button" className="link danger" disabled={disabled} onClick={() => void removeKey()}>Apagar chave</button></div>
          {models ? (
            <label>Modelo
              <select value={config.models[p] ?? ''} disabled={disabled} onChange={(e) => patch({ models: { [p]: e.target.value } })}>
                {models.map((m) => <option key={m} value={m}>{m}</option>)}
              </select>
            </label>
          ) : !cloudError && <p className="muted">A ver os modelos da conta…</p>}
          {cloudError && models === undefined && <button type="button" className="btn ghost small" onClick={() => void loadModels(p)}>Tentar outra vez</button>}
        </>
      ) : (
        <>
          <label>Chave de API
            <input type="password" autoComplete="off" spellCheck={false} placeholder={info.keyHint} value={keyInput} onChange={(e) => setKeyInput(e.target.value)} />
          </label>
          <div className="row between">
            <button type="button" className="link" onClick={() => info.keyUrl && void window.api.openExternal(info.keyUrl)}>Onde arranjo a chave?</button>
            <button type="button" className="btn primary small" disabled={busy || keyInput.trim().length < 10} onClick={() => void saveKey()}>{busy ? 'A testar…' : 'Guardar e testar'}</button>
          </div>
          <p className="muted">A chave fica guardada cifrada neste computador. Para a testar, a app só pede a lista de modelos (não envia fotos).</p>
        </>
      )}
      {cloudError && <p className="alert error small">{cloudError}</p>}
      <p className="muted">Usa a chave de um plano pago: nas versões grátis, o serviço pode usar as fotos para treinar a IA. Cada foto avaliada custa uns cêntimos (ver o preço do modelo na página do serviço).</p>
    </div>
  )
}
