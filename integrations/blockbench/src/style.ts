export const style = `
#allin-assets-sync{height:21px;flex:none;align-items:center;margin:0 5px;padding:0 9px;font-size:12px;color:var(--color-accent);background:var(--color-ui);border-radius:4px}
#allin-assets-sync[data-state=failed],#allin-assets-sync[data-state=conflict]{color:var(--color-error)}
.aa-ui{display:flex;flex-direction:column;gap:12px;font-size:14px;text-align:left;padding:4px;min-width:0}
.aa-ui .aa-grid{display:grid;grid-template-columns:1fr 1fr;gap:12px;min-width:0}
.aa-ui .aa-line{display:flex;gap:8px;align-items:center;justify-content:space-between;flex-wrap:wrap}
.aa-ui .aa-tools{display:flex;gap:6px;flex-wrap:wrap}
.aa-ui label,.aa-ui form,.aa-ui .aa-pane{display:grid;gap:6px;min-width:0;grid-template-columns:minmax(0,1fr)}
.aa-ui form,.aa-ui .aa-pane{gap:12px}
.aa-ui input,.aa-ui select,.aa-ui textarea{display:block;width:100%;min-width:0;color:var(--color-text);background:var(--color-back);padding:5px 9px;border:1px solid var(--color-border);border-radius:4px;min-height:32px}
.aa-ui select option{background:var(--color-ui);color:var(--color-text)}
.aa-ui textarea{height:74px;resize:vertical;font-family:monospace;font-size:12px}
.aa-ui button{padding:4px 12px;border-radius:4px;min-height:30px;height:auto;max-width:100%;white-space:normal}
.aa-ui button.aa-primary{background:var(--color-accent);color:var(--color-accent_text)}
.aa-ui button:disabled{opacity:.55;cursor:wait}
.aa-ui .aa-note,.aa-ui small{color:var(--color-subtle_text);font-size:12px;overflow-wrap:anywhere}
.aa-ui .aa-error{color:var(--color-error);font-size:13px;overflow-wrap:anywhere}
.aa-ui .aa-error:empty,.aa-ui .aa-project:empty{display:none}
.aa-ui .aa-project{padding:10px 12px;background:var(--color-back);display:grid;gap:7px;border-left:3px solid var(--color-accent);overflow-wrap:anywhere}
.aa-ui .aa-items{max-height:min(315px,35vh);overflow:auto;background:var(--color-back);border:1px solid var(--color-border);padding:4px}
.aa-ui .aa-items button{display:flex;width:100%;gap:12px;justify-content:space-between;align-items:center;text-align:left;background:none;padding:9px 10px}
.aa-ui .aa-items button:hover,.aa-ui .aa-items button:focus{background:var(--color-selected)}
.aa-ui .aa-items span{overflow-wrap:anywhere;min-width:0}
.aa-ui .aa-items small{flex:none;max-width:43%}
.aa-ui summary{cursor:pointer;margin-bottom:6px}
@media(max-width:620px){.aa-ui .aa-grid{grid-template-columns:1fr}}
`
