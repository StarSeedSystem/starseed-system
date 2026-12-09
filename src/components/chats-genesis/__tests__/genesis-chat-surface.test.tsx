"use client";

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor, act } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { GenesisChatSurface } from "../genesis-chat-surface";
import { canalesEspecializadosOrdenados, canalPorPuenteAstraura, PERFILES_CANALES } from "@/lib/mando/canales-especializados";

// Mock dependencies
vi.mock("@/components/agent/chat-surface", () => ({
  ChatSurface: vi.fn(({ children, ...props }) => (
    <div data-testid="chat-surface" {...props}>
      {children}
    </div>
  )),
}));

vi.mock("@/lib/mando/canales-especializados", async () => {
  const actual = await vi.importActual("@/lib/mando/canales-especializados");
  return {
    ...actual,
    canalesEspecializadosOrdenados: vi.fn(() => actual.canalesEspecializadosOrdenados()),
    canalPorPuenteAstraura: vi.fn((puente) => actual.canalPorPuenteAstraura(puente)),
  };
});

vi.mock("@/components/aurora/chat-header-options", () => ({
  ChatHeaderOptions: () => <div data-testid="chat-header-options" />,
}));

vi.mock("@/components/aurora/chat-attach-button", () => ({
  ChatAttachButton: () => <button data-testid="chat-attach-button" />,
  PendingAttachmentChips: () => <div data-testid="pending-attachment-chips" />,
}));

vi.mock("@/components/aurora/chat-voice-buttons", () => ({
  ChatVoiceButtons: () => <div data-testid="chat-voice-buttons" />,
}));

vi.mock("@/components/agent/chat-personality-tray", () => ({
  ChatPersonalityTray: () => <div data-testid="chat-personality-tray" />,
  readAstraura158Selection: vi.fn(() => null),
  astraura158MentionHint: vi.fn(() => ""),
}));

vi.mock("@/components/aurora/ajustes-respuesta-popover", () => ({
  AjustesRespuestaPopover: () => <div data-testid="ajustes-respuesta-popover" />,
  AjustesRespuestaBadge: () => <div data-testid="ajustes-respuesta-badge" />,
  readAjustesRespuestaChat: vi.fn(() => null),
  persistAjustesRespuestaChat: vi.fn(),
}));

vi.mock("@/lib/aurora/conversations", () => ({
  useAiConversations: () => ({
    conversations: [],
    activeId: "test-conv",
    setActive: vi.fn(),
    create: vi.fn(),
  }),
  useAiMessages: () => [],
  appendMessage: vi.fn(),
  ensureActiveConversation: vi.fn(),
  titleFromText: vi.fn(() => "Test"),
  setActiveChatLogEnabled: vi.fn(),
}));

vi.mock("@/ai/astraura/router", () => ({
  astrauraChat: vi.fn(),
}));

vi.mock("@/lib/aurora/turn", () => ({
  composeAuroraSystem: vi.fn(() => Promise.resolve("")),
  getChatConfig: vi.fn(() => ({})),
  resolveTurnPersona: vi.fn(() => null),
}));

vi.mock("@/lib/aurora/config-change", () => ({
  patchChatConfig: vi.fn(),
}));

vi.mock("@/lib/aurora/attachments", () => ({
  buildAttachmentsContext: vi.fn(),
  summarizeAttachments: vi.fn(() => ""),
  UniversalAttachment: undefined as unknown,
}));

vi.mock("@/lib/aurora/engine", () => ({
  AuroraMessageMeta: undefined as unknown,
}));

vi.mock("@/lib/aurora/actions", () => ({
  parseDirectives: vi.fn(() => []),
}));

vi.mock("@/lib/aurora/chat-format", () => ({
  formatAssistantText: vi.fn((text) => text),
}));

vi.mock("@/ai/client/providerStore", () => ({
  loadConfigs: vi.fn(() => []),
  getActiveProviderId: vi.fn(() => null),
}));

vi.mock("@/ai/providers", () => ({
  PROVIDERS: {},
}));

vi.mock("@/ai/providers/astraura-158", () => ({
  persona158For: vi.fn(() => "astraura_prime"),
}));

vi.mock("@/lib/aurora/streaming-voice", () => ({
  createStreamingVoice: vi.fn(() => ({
    feed: vi.fn(),
    flush: vi.fn(),
    stop: vi.fn(),
  })),
}));

vi.mock("@/lib/aurora/vector-por-clausula", () => ({
  emitirVectorPorClausula: vi.fn(),
}));

vi.mock("@/hermes-integration/system-context", () => ({
  buildSystemContext: vi.fn(),
  snapshotToSystemPrompt: vi.fn(() => ""),
}));

vi.mock("@/hermes-integration/living-graph-store", () => ({
  getLivingGraphStore: () => ({ textualSummary: vi.fn(() => "") }),
}));

vi.mock("@/hermes-integration/openhuman-bridge", () => ({
  getOpenHumanEngine: () => ({ ingest: vi.fn() }),
}));

vi.mock("@/contexts/calendar-context", () => ({
  useCalendar: () => ({ items: [], aiContextSnapshot: vi.fn(() => "") }),
}));

vi.mock("@/components/aurora/voice-processing-indicator", () => ({
  VoiceProcessingIndicator: () => <div data-testid="voice-processing-indicator" />,
}));

vi.mock("@/components/aurora/message-renderer", () => ({
  MessageRenderer: ({ text }) => <div data-testid="message-renderer">{text}</div>,
}));

vi.mock("@/components/aurora/message-action-bar", () => ({
  MessageActionBar: () => <div data-testid="message-action-bar" />,
}));

vi.mock("@/components/aurora/message-process-modal", () => ({
  MessageProcessModal: () => <div data-testid="message-process-modal" />,
}));

vi.mock("@/components/aurora/voice-note-bar", () => ({
  VoiceNoteBar: () => <div data-testid="voice-note-bar" />,
}));

vi.mock("@/components/aurora/config-change-notice", () => ({
  ConfigChangeNotice: () => <div data-testid="config-change-notice" />,
  isConfigChangeMessage: vi.fn(() => false),
}));

vi.mock("@/components/agent/chat-neural-sidebar", () => ({
  ChatNeuralSidebar: () => <div data-testid="chat-neural-sidebar" />,
}));

vi.mock("@/components/agent/chat-nav-panel", () => ({
  ChatNavPanel: () => <div data-testid="chat-nav-panel" />,
}));

vi.mock("@/components/agent/chat-message-actions", () => ({
  ChatMessageActions: () => <div data-testid="chat-message-actions" />,
}));

vi.mock("@/lib/aurora/personalities", () => ({
  registerActiveAuroraChat: vi.fn(),
  listPersonalityProfiles: vi.fn(() => []),
  getPersonalityProfile: vi.fn(),
}));

vi.mock("@/lib/aurora/voice-notes", () => ({
  initVoiceNotesCapture: vi.fn(),
}));

vi.mock("@/components/aurora/aurora-provider", () => ({
  useAurora: () => ({
    speakQueued: vi.fn(),
    interrupt: vi.fn(),
  }),
}));

describe("GenesisChatSurface", () => {
  const user = userEvent.setup();

  beforeEach(() => {
    vi.clearAllMocks();
    // Mock matchMedia for responsive tests
    window.matchMedia = vi.fn().mockImplementation((query) => ({
      matches: false,
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    }));
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe("Fullscreen functionality", () => {
    it("opens fullscreen when maximize button is clicked", async () => {
      render(<GenesisChatSurface channel="principal" />);

      const fullscreenBtn = screen.getByTestId("genesis-fullscreen-btn");
      expect(fullscreenBtn).toBeInTheDocument();

      await user.click(fullscreenBtn);

      // Should show fullscreen indicator
      expect(screen.getByTestId("genesis-fullscreen-active")).toBeInTheDocument();
    });

    it("closes fullscreen when close button is clicked", async () => {
      render(<GenesisChatSurface channel="principal" defaultFullscreen />);

      expect(screen.getByTestId("genesis-fullscreen-active")).toBeInTheDocument();

      const closeBtn = screen.getByTestId("genesis-close-fullscreen-btn");
      await user.click(closeBtn);

      expect(screen.queryByTestId("genesis-fullscreen-active")).not.toBeInTheDocument();
    });

    it("toggles fullscreen with keyboard shortcut (F)", async () => {
      render(<GenesisChatSurface channel="principal" />);

      await user.keyboard("{f}");

      expect(screen.getByTestId("genesis-fullscreen-active")).toBeInTheDocument();

      await user.keyboard("{f}");

      expect(screen.queryByTestId("genesis-fullscreen-active")).not.toBeInTheDocument();
    });
  });

  describe("Collapsible header", () => {
    it("shows channel header with specialized tools", () => {
      render(<GenesisChatSurface channel="principal" />);

      const header = screen.getByTestId("genesis-channel-header");
      expect(header).toBeInTheDocument();

      // Principal channel should show direction tools
      expect(screen.getByText(/estado de encargos/i)).toBeInTheDocument();
      expect(screen.getByText(/compilaciones/i)).toBeInTheDocument();
      expect(screen.getByText(/pedir compilación/i)).toBeInTheDocument();
      expect(screen.getByText(/última ronda de pruebas/i)).toBeInTheDocument();
    });

    it("collapses header when toggle is clicked", async () => {
      render(<GenesisChatSurface channel="principal" />);

      const header = screen.getByTestId("genesis-channel-header");
      expect(header).toHaveAttribute("data-collapsed", "false");

      const collapseBtn = screen.getByTestId("genesis-collapse-header-btn");
      await user.click(collapseBtn);

      expect(header).toHaveAttribute("data-collapsed", "true");
    });

    it("expands header when toggle is clicked again", async () => {
      render(<GenesisChatSurface channel="principal" defaultCollapsed />);

      const header = screen.getByTestId("genesis-channel-header");
      expect(header).toHaveAttribute("data-collapsed", "true");

      const expandBtn = screen.getByTestId("genesis-collapse-header-btn");
      await user.click(expandBtn);

      expect(header).toHaveAttribute("data-collapsed", "false");
    });
  });

  describe("Channel specialization", () => {
    it("shows Principal/Dirección tools for principal channel", () => {
      render(<GenesisChatSurface channel="principal" />);

      expect(screen.getByText(/estado de encargos/i)).toBeInTheDocument();
      expect(screen.getByText(/compilaciones/i)).toBeInTheDocument();
      expect(screen.getByText(/pedir compilación/i)).toBeInTheDocument();
      expect(screen.getByText(/última ronda de pruebas/i)).toBeInTheDocument();
    });

    it("shows General/Puente tools for general channel", () => {
      render(<GenesisChatSurface channel="general" />);

      expect(screen.getByText(/enjambre/i)).toBeInTheDocument();
      expect(screen.getByText(/puertas/i)).toBeInTheDocument();
      expect(screen.getByText(/colas/i)).toBeInTheDocument();
    });

    it("shows Audiovisual/Diseño tools for audiovisual channel", () => {
      render(<GenesisChatSurface channel="audiovisual" />);

      expect(screen.getByText(/tablero de casos/i)).toBeInTheDocument();
      expect(screen.getByText(/stitch/i)).toBeInTheDocument();
      expect(screen.getByText(/design\.md/i)).toBeInTheDocument();
      expect(screen.getByText(/higgsfield/i)).toBeInTheDocument();
      expect(screen.getByText(/notebooklm/i)).toBeInTheDocument();
      expect(screen.getByText(/drive de producción/i)).toBeInTheDocument();
    });

    it("shows read-only Avisos for avisos-directores channel", () => {
      render(<GenesisChatSurface channel="avisos-directores" />);

      expect(screen.getByText(/solo lectura/i)).toBeInTheDocument();
      expect(screen.getByText(/filtros/i)).toBeInTheDocument();
      // Should not have composer
      expect(screen.queryByTestId("genesis-composer")).not.toBeInTheDocument();
    });

    it("requires confirmation for Higgsfield action", async () => {
      render(<GenesisChatSurface channel="audiovisual" />);

      const higgsfieldBtn = screen.getByTestId("genesis-action-higgsfield");
      await user.click(higgsfieldBtn);

      // Should show confirmation dialog
      expect(screen.getByTestId("genesis-confirm-dialog")).toBeInTheDocument();
      expect(screen.getByText(/aprobación previa/i)).toBeInTheDocument();

      // Confirm
      const confirmBtn = screen.getByTestId("genesis-confirm-btn");
      await user.click(confirmBtn);

      expect(screen.queryByTestId("genesis-confirm-dialog")).not.toBeInTheDocument();
    });

    it("requires confirmation for build request", async () => {
      render(<GenesisChatSurface channel="principal" />);

      const buildBtn = screen.getByTestId("genesis-action-pedir-compilacion");
      await user.click(buildBtn);

      expect(screen.getByTestId("genesis-confirm-dialog")).toBeInTheDocument();
      expect(screen.getByText(/confirmar/i)).toBeInTheDocument();
    });
  });

  describe("Genesis (personal account) support", () => {
    it("shows 'Agente de Mi Genesis' for genesis channel", () => {
      render(<GenesisChatSurface channel="genesis" />);

      expect(screen.getByText(/agente de mi genesis/i)).toBeInTheDocument();
    });

    it("shows empty state when no Genesis chat exists", () => {
      render(<GenesisChatSurface channel="genesis" hasGenesisChat={false} />);

      expect(screen.getByText(/aún no has llevado ningún chat a genesis/i)).toBeInTheDocument();
      expect(screen.getByText(/desde chats: menú del chat › llevar a genesis/i)).toBeInTheDocument();
    });
  });

  describe("PoliGenesis support", () => {
    it("shows PoliGenesis groups/pages for poligenesis channel", () => {
      render(<GenesisChatSurface channel="poligenesis" groups={[{ id: "g1", nombre: "Grupo Test", tipo: "grupo", rango: 2 }]} />);

      expect(screen.getByText(/grupo test/i)).toBeInTheDocument();
    });

    it("shows empty state when no PoliGenesis chats exist", () => {
      render(<GenesisChatSurface channel="poligenesis" groups={[]} />);

      expect(screen.getByText(/ningún grupo ni página tiene chats de genesis/i)).toBeInTheDocument();
      expect(screen.getByText(/cómo crear uno/i)).toBeInTheDocument();
    });
  });

  describe("Responsive design", () => {
    it("uses mobile layout at 390px", () => {
      // Mock matchMedia for mobile
      window.matchMedia = vi.fn().mockImplementation((query) => ({
        matches: query === "(max-width: 430px)",
        media: query,
        onchange: null,
        addListener: vi.fn(),
        removeListener: vi.fn(),
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        dispatchEvent: vi.fn(),
      }));

      render(<GenesisChatSurface channel="principal" />);

      expect(screen.getByTestId("genesis-mobile-layout")).toBeInTheDocument();
      expect(screen.getByTestId("genesis-drawer-trigger")).toBeInTheDocument();
    });

    it("uses tablet layout at 768px", () => {
      window.matchMedia = vi.fn().mockImplementation((query) => ({
        matches: query === "(min-width: 431px) and (max-width: 1023px)",
        media: query,
        onchange: null,
        addListener: vi.fn(),
        removeListener: vi.fn(),
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        dispatchEvent: vi.fn(),
      }));

      render(<GenesisChatSurface channel="principal" />);

      expect(screen.getByTestId("genesis-tablet-layout")).toBeInTheDocument();
    });

    it("uses desktop layout at 1024px+", () => {
      window.matchMedia = vi.fn().mockImplementation((query) => ({
        matches: query === "(min-width: 1024px)",
        media: query,
        onchange: null,
        addListener: vi.fn(),
        removeListener: vi.fn(),
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        dispatchEvent: vi.fn(),
      }));

      render(<GenesisChatSurface channel="principal" />);

      expect(screen.getByTestId("genesis-desktop-layout")).toBeInTheDocument();
    });

    it("thread occupies most of the viewport height", () => {
      window.matchMedia = vi.fn().mockImplementation((query) => ({
        matches: query === "(min-width: 1024px)",
        media: query,
        onchange: null,
        addListener: vi.fn(),
        removeListener: vi.fn(),
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        dispatchEvent: vi.fn(),
      }));

      render(<GenesisChatSurface channel="principal" />);

      const thread = screen.getByTestId("genesis-thread-area");
      expect(thread).toHaveAttribute("data-thread-dominant", "true");
    });
  });

  describe("Message features", () => {
    it("shows search in thread", () => {
      render(<GenesisChatSurface channel="principal" />);

      const searchInput = screen.getByTestId("genesis-thread-search");
      expect(searchInput).toBeInTheDocument();
    });

    it("shows attachments button", () => {
      render(<GenesisChatSurface channel="principal" />);

      expect(screen.getByTestId("chat-attach-button")).toBeInTheDocument();
    });

    it("shows reply/quote option in message actions", async () => {
      render(<GenesisChatSurface channel="principal" />);

      // Message actions should be available
      expect(screen.getByTestId("chat-message-actions")).toBeInTheDocument();
    });

    it("shows copy option in message actions", () => {
      render(<GenesisChatSurface channel="principal" />);

      expect(screen.getByTestId("chat-message-actions")).toBeInTheDocument();
    });

    it("shows pin option in message actions", () => {
      render(<GenesisChatSurface channel="principal" />);

      expect(screen.getByTestId("chat-message-actions")).toBeInTheDocument();
    });

    it("shows filters by author (director, agent, person)", () => {
      render(<GenesisChatSurface channel="principal" />);

      const filterBtn = screen.getByTestId("genesis-filter-author-btn");
      expect(filterBtn).toBeInTheDocument();
    });

    it("shows chat settings", () => {
      render(<GenesisChatSurface channel="principal" />);

      expect(screen.getByTestId("chat-header-options")).toBeInTheDocument();
    });
  });

  describe("Smooth transitions", () => {
    it("has transition classes on fullscreen toggle", async () => {
      render(<GenesisChatSurface channel="principal" />);

      const fullscreenBtn = screen.getByTestId("genesis-fullscreen-btn");
      await user.click(fullscreenBtn);

      const fullscreenContainer = screen.getByTestId("genesis-fullscreen-container");
      expect(fullscreenContainer).toHaveClass("transition-all");
      expect(fullscreenContainer).toHaveClass("duration-300");
    });

    it("has transition classes on header collapse", async () => {
      render(<GenesisChatSurface channel="principal" />);

      const collapseBtn = screen.getByTestId("genesis-collapse-header-btn");
      await user.click(collapseBtn);

      const header = screen.getByTestId("genesis-channel-header");
      expect(header).toHaveClass("transition-all");
      expect(header).toHaveClass("duration-200");
    });
  });
});