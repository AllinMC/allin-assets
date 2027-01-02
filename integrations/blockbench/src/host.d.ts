interface BBProject {
  name: string
  saved: boolean
  save_path: string
  select(): boolean
}
declare const Project: BBProject | 0
declare const Codecs: {
  project: {
    load(model: unknown, file: { path: string; no_file: true }): void
    compile(options: {
      raw: true
      bitmaps: true
      absolute_paths: false
      reference_images: false
    }): unknown
  }
}
declare const BBPlugin: {
  register(
    id: string,
    metadata: {
      title: string
      author: string
      description: string
      version: string
      min_version: string
      variant: 'desktop'
      icon: string
      onload(): void
      onunload(): void
    },
  ): void
}
declare const Blockbench: {
  showQuickMessage(message: string, time?: number): void
  addCSS(styles: string): { delete(): void }
  export(options: {
    type: string
    extensions: string[]
    name: string
    content: string
    savetype: 'text'
  }): void
  on(name: string, listener: (data: { project: BBProject }) => void): void
  removeListener(name: string, listener: (data: { project: BBProject }) => void): void
}
declare class Action {
  constructor(
    id: string,
    options: { name: string; icon: string; click(): void; condition?: () => boolean },
  )
  delete(): void
}
declare const MenuBar: {
  addAction(action: Action, path: string): void
  removeAction(path: string): void
}
declare class Dialog {
  constructor(options: {
    id: string
    title: string
    lines: HTMLElement[]
    width: number
    buttons: string[]
    confirmIndex: number
    cancelIndex: number
    onButton(): void
  })
  show(): void
  hide(): void
  delete(): void
}
