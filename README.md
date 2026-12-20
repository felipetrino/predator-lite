# PredatorLite

Lightweight open-source alternative to Acer PredatorSense for the **Acer Predator Helios 300 (PH315-52)**, built with Electron and direct WMI calls (`AcerGamingFunction`).

[English](#english) | [Português (BR)](#português-br)

---

## English

### Overview

PredatorLite replaces the core day-to-day features of Acer PredatorSense without heavy background services. It communicates directly with the motherboard firmware via PowerShell CIM calls to the `root\WMI` `AcerGamingFunction` class, exposing fan control, hardware monitoring, and 4-zone static RGB keyboard customization through a minimal desktop and system tray interface.

### Features

- **Fan Mode Control:** Switch between **Auto** and **Max (Turbo)** modes.
- **Manual Fan Speed:** Independent sliders (`0%`–`100%`) for CPU and GPU fans.
- **Live Monitoring:** Reads CPU, GPU, and system temperatures alongside CPU and GPU fan RPM every 3 seconds (automatically pauses polling when the window is hidden or minimized to the tray).
- **4-Zone Static RGB Keyboard:** Independent color pickers for all 4 keyboard zones, a one-click **Sync Colors** action, and local color persistence via `localStorage`.
- **System Tray Support:** Closing the window hides it to the tray; right-click menu provides quick access to **Open**, **Auto**, **Max (Turbo)**, and **Exit**.
- **Bilingual UI:** Switch between **Português (BR)** and **English (US)**, saved automatically in `localStorage`.

### Tested Hardware & Compatibility

- **Model:** Acer Predator Helios 300 (`PH315-52`)
- **BIOS:** `V1.12`
- **OS:** Windows (with `root\WMI` `AcerGamingFunction` available)

Other Acer Predator models or BIOS revisions may use different sensor IDs or expect a different parameter type for `SetGamingRgbKb` (e.g., byte array instead of `UInt32`). Verify your WMI class signatures before adapting.

### Requirements

- Windows 10/11 with PowerShell (`powershell.exe`)
- **Administrator privileges** (required for `AcerGamingFunction` WMI calls)
- [Node.js](https://nodejs.org/) and `npm` (tested with Node.js `v26.15.1` and Electron `^45.8.2`)

### Installation & Usage

1. Clone the repository and install dependencies:
   ```powershell
   git clone [https://github.com/felipetrino/predator-lite.git](https://github.com/felipetrino/predator-lite.git)
   cd predator-lite
   npm install
   ```

2. Open **PowerShell as Administrator**, navigate to the project folder, and start the app:
   ```powershell
   npm start
   ```

### WMI Reference (`PH315-52`, BIOS `V1.12`)

All calls target `root\WMI` → `AcerGamingFunction` via `Get-CimInstance` / `Invoke-CimMethod`.

| Method | Purpose | Input Format (`gmInput`) | Notes |
| --- | --- | --- | --- |
| `SetGamingFanBehavior` | Set fan mode | `(mode << 16) \| target` | `target`: `0x1` (CPU), `0x8` (GPU). `mode`: `1` (Auto), `2` (Max/Turbo), `3` (Manual) |
| `SetGamingFanSpeed` | Manual fan speed | `(percent << 8) \| target` | `target`: `1` (CPU), `4` (GPU). Requires manual mode (`0x30001` / `0x30008`) first |
| `GetGamingSysInfo` | Read temps / RPM | `UInt32` sensor ID | Output in `(gmOutput >> 8)` when `(gmOutput & 0xFF) == 0` |
| `SetGamingRgbKb` | 4-zone static RGB | `UInt32`: `(B << 24) \| (G << 16) \| (R << 8) \| zone` | `zone`: `1`, `2`, `4`, `8` (left to right) |

**Mapped `GetGamingSysInfo` Sensor IDs:**

- `0x101` — CPU Temperature (°C, mask `0xFF`)
- `0xA01` — GPU Temperature (°C, mask `0xFF`)
- `0x301` — System Temperature (°C, mask `0xFF`)
- `0x201` — CPU Fan Speed (RPM, mask `0xFFFF`)
- `0x601` — GPU Fan Speed (RPM, mask `0xFFFF`; typically reads `0` when the fan is idle/stopped)

### Project Structure

```text
predator-lite/
├── main.js            # Electron main process, tray, IPC handlers, WMI PowerShell calls
├── preload.js         # Context-isolated bridge exposing predatorAPI
├── index.html         # UI layout and styles
├── renderer.js        # UI state, i18n (PT-BR/EN-US), polling loop, localStorage persistence
├── package.json       # Scripts, metadata, and Electron dependency
├── package-lock.json  # Locked dependency tree
├── LICENSE            # GNU General Public License v3.0
├── README.md          # Bilingual documentation (EN / PT-BR)
└── .gitignore
```

### Changelog

- **`v2.0.0`** — Added live temperature/RPM monitoring (every 3s, paused when hidden) and 4-zone static RGB keyboard control; switched PowerShell execution to `-EncodedCommand`.
- **`v1.0.0`** — Initial release with WMI fan control (Auto, Max/Turbo, manual sliders), system tray integration, and bilingual UI (`PT-BR` / `EN-US`).

### Notes & Disclaimer

- **RGB behavior:** `SetGamingRgbKb` updates static zone colors. If an animated firmware lighting effect (wave, breathing, etc.) is active, the keyboard controller can override static colors.
- **GPU RPM at idle:** `0 RPM` is expected when the GPU fan is stopped in Auto mode.
- **Use at your own risk:** This software sends direct WMI commands to system hardware. Setting fans to low values or `0%` manually under load can cause overheating. Always verify temperatures when using manual speeds.

### License

Distributed under the [GNU General Public License v3.0](LICENSE) (`GPL-3.0-or-later`). Modified versions and compiled builds that are distributed must remain under the same license with source code available.

---

## Português (BR)

### Visão Geral

O **PredatorLite** é uma alternativa leve e open-source ao Acer PredatorSense para o **Acer Predator Helios 300 (PH315-52)**, feita em Electron com chamadas WMI diretas à classe `AcerGamingFunction` (`root\WMI`). O objetivo é entregar os controles essenciais do dia a dia sem serviços pesados rodando em segundo plano.

### Recursos

- **Modos de Ventoinha:** Alterna entre **Auto** e **Max (Turbo)**.
- **Controle Manual:** Sliders independentes (`0%`–`100%`) para as ventoinhas da CPU e da GPU.
- **Monitoramento ao Vivo:** Lê temperaturas da CPU, GPU e sistema, além do RPM das ventoinhas a cada 3 segundos (pausa automaticamente quando a janela está oculta ou minimizada na bandeja).
- **Teclado RGB (4 Zonas Estáticas):** Seletores de cor independentes por zona, botão **Igualar Cores** e salvamento automático no `localStorage`.
- **Bandeja do Sistema (Tray):** Fechar a janela apenas a esconde na bandeja; o menu de contexto oferece acesso rápido a **Abrir**, **Auto**, **Max (Turbo)** e **Sair**.
- **Interface Bilíngue:** Alterna entre **Português (BR)** e **English (US)**, mantendo a preferência salva no `localStorage`.

### Hardware Testado e Compatibilidade

- **Modelo:** Acer Predator Helios 300 (`PH315-52`)
- **BIOS:** `V1.12`
- **Sistema:** Windows (com a classe `root\WMI` `AcerGamingFunction`)

Outros modelos da linha Predator ou versões de BIOS diferentes podem usar outros IDs de sensores ou esperar outro tipo de parâmetro no `SetGamingRgbKb` (por exemplo, array de bytes em vez de `UInt32`). Confira a assinatura dos métodos WMI antes de adaptar.

### Requisitos

- Windows 10/11 com PowerShell (`powershell.exe`)
- **Permissões de Administrador** (necessárias para executar chamadas WMI em `AcerGamingFunction`)
- [Node.js](https://nodejs.org/) e `npm` (testado com Node.js `v26.15.1` e Electron `^45.8.2`)

### Instalação e Uso

1. Clone o repositório e instale as dependências:
   ```powershell
   git clone [https://github.com/felipetrino/predator-lite.git](https://github.com/felipetrino/predator-lite.git)
   cd predator-lite
   npm install
   ```

2. Abra o **PowerShell como Administrador**, entre na pasta do projeto e inicie o app:
   ```powershell
   npm start
   ```

### Referência WMI (`PH315-52`, BIOS `V1.12`)

Todas as chamadas usam `Get-CimInstance` / `Invoke-CimMethod` em `root\WMI` → `AcerGamingFunction`.

| Método | Função | Formato (`gmInput`) | Observações |
| --- | --- | --- | --- |
| `SetGamingFanBehavior` | Modo das ventoinhas | `(modo << 16) \| alvo` | `alvo`: `0x1` (CPU), `0x8` (GPU). `modo`: `1` (Auto), `2` (Max/Turbo), `3` (Manual) |
| `SetGamingFanSpeed` | Velocidade manual | `(percentual << 8) \| alvo` | `alvo`: `1` (CPU), `4` (GPU). Exige ativar o modo manual (`0x30001` / `0x30008`) antes |
| `GetGamingSysInfo` | Temperaturas / RPM | ID do sensor (`UInt32`) | Valor em `(gmOutput >> 8)` quando `(gmOutput & 0xFF) == 0` |
| `SetGamingRgbKb` | RGB estático (4 zonas) | `UInt32`: `(B << 24) \| (G << 16) \| (R << 8) \| zona` | `zona`: `1`, `2`, `4`, `8` (da esquerda para a direita) |

**IDs de sensores mapeados no `GetGamingSysInfo`:**

- `0x101` — Temperatura da CPU (°C, máscara `0xFF`)
- `0xA01` — Temperatura da GPU (°C, máscara `0xFF`)
- `0x301` — Temperatura do Sistema (°C, máscara `0xFF`)
- `0x201` — Rotação da ventoinha da CPU (RPM, máscara `0xFFFF`)
- `0x601` — Rotação da ventoinha da GPU (RPM, máscara `0xFFFF`; normalmente marca `0` quando parada em repouso)

### Estrutura do Projeto

```text
predator-lite/
├── main.js            # Processo principal Electron, tray, IPC e chamadas WMI via PowerShell
├── preload.js         # Ponte segura (contextIsolation) expondo predatorAPI
├── index.html         # Layout e estilos da interface
├── renderer.js        # Estado da UI, traduções (PT-BR/EN-US), polling e localStorage
├── package.json       # Scripts, metadados e dependência do Electron
├── package-lock.json  # Árvore de dependências travada
├── LICENSE            # GNU General Public License v3.0
├── README.md          # Documentação bilíngue (EN / PT-BR)
└── .gitignore
```

### Histórico de Versões

- **`v2.0.0`** — Monitoramento ao vivo de temperaturas/RPM (a cada 3s, pausando quando oculto), controle RGB estático de 4 zonas e uso de `-EncodedCommand` no PowerShell.
- **`v1.0.0`** — Versão inicial com controle de ventoinhas via WMI (Auto, Max/Turbo e manual), ícone na bandeja e interface bilíngue (`PT-BR` / `EN-US`).

### Observações e Aviso

- **Teclado RGB:** O método `SetGamingRgbKb` aplica cores estáticas. Se algum efeito dinâmico do firmware (onda, respiração etc.) estiver ativo, o controlador pode sobrescrever as cores estáticas.
- **GPU em 0 RPM:** É esperado em repouso quando a ventoinha da GPU está desligada no modo Auto.
- **Uso por conta e risco:** O app envia comandos WMI diretamente ao hardware. Definir rotações muito baixas ou `0%` manualmente sob carga pode causar superaquecimento. Monitore sempre as temperaturas ao usar o modo manual.

### Licença

Distribuído sob a [GNU General Public License v3.0](LICENSE) (`GPL-3.0-or-later`). Versões modificadas e executáveis compilados que forem distribuídos devem permanecer sob a mesma licença, com o código-fonte disponível.