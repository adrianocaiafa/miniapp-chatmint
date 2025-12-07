// In-memory storage para conversas (MVP simples)
// Em produção, usar Redis ou banco de dados para persistência
// Conversas expiram após 24 horas

type Message = {
  sender: string;
  text: string;
  time: string;
  timestamp: number;
};

type Conversation = {
  conversationId: string;
  participants: string[];
  messages: Message[];
  lastUpdated: number;
};

const conversationStore = new Map<string, Conversation>();

const CONVERSATION_EXPIRY = 24 * 60 * 60 * 1000; // 24 horas

// Gera ID único para uma conversa baseado nos participantes
export function getConversationId(address1: string, address2: string): string {
  const sorted = [address1.toLowerCase(), address2.toLowerCase()].sort();
  // Gera hash simples dos endereços
  const combined = sorted.join('|');
  return Buffer.from(combined).toString('base64').slice(0, 32);
}

// Obtém ou cria uma conversa
export async function getConversation(
  conversationId: string
): Promise<Conversation | null> {
  const conv = conversationStore.get(conversationId);
  
  // Limpa conversas expiradas
  if (conv && Date.now() - conv.lastUpdated > CONVERSATION_EXPIRY) {
    conversationStore.delete(conversationId);
    return null;
  }
  
  return conv || null;
}

// Adiciona mensagem a uma conversa
export async function addMessage(
  conversationId: string,
  participants: string[],
  message: Message
): Promise<Conversation> {
  let conv = conversationStore.get(conversationId);
  
  if (!conv) {
    // Cria nova conversa
    conv = {
      conversationId,
      participants,
      messages: [],
      lastUpdated: Date.now(),
    };
  }
  
  // Adiciona mensagem
  conv.messages.push(message);
  conv.lastUpdated = Date.now();
  
  conversationStore.set(conversationId, conv);
  
  return conv;
}

// Limpa conversas expiradas (pode ser chamado periodicamente)
export function cleanupExpiredConversations(): void {
  const now = Date.now();
  for (const [id, conv] of conversationStore.entries()) {
    if (now - conv.lastUpdated > CONVERSATION_EXPIRY) {
      conversationStore.delete(id);
    }
  }
}

// Helper para obter todas as conversas (debugging)
export function getAllConversations(): Conversation[] {
  return Array.from(conversationStore.values());
}

