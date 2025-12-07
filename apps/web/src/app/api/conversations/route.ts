import { NextResponse } from "next/server";
import {
  getConversation,
  addMessage,
  getConversationId,
  cleanupExpiredConversations,
} from "@/lib/conversation-store";
import { getFidByAddress } from "@/lib/memory-store";
import { sendFrameNotification } from "@/lib/notification-client";

// GET - Buscar mensagens de uma conversa
export async function GET(request: Request) {
  try {
    // Limpa conversas expiradas antes de buscar
    cleanupExpiredConversations();
    
    const { searchParams } = new URL(request.url);
    const conversationId = searchParams.get("conversationId");
    
    if (!conversationId || conversationId.trim().length === 0) {
      return NextResponse.json(
        { error: "conversationId is required" },
        { status: 400 }
      );
    }
    
    const conversation = await getConversation(conversationId);
    
    if (!conversation) {
      return NextResponse.json({
        conversationId,
        messages: [],
        participants: [],
      });
    }
    
    return NextResponse.json({
      conversationId: conversation.conversationId,
      messages: conversation.messages,
      participants: conversation.participants,
    });
  } catch (error) {
    console.error("Error fetching conversation:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}

// POST - Adicionar mensagem a uma conversa
export async function POST(request: Request) {
  try {
    cleanupExpiredConversations();
    
    const body = await request.json();
    const { conversationId, participants, message } = body;
    
    if (!conversationId || !participants || !message) {
      return NextResponse.json(
        { error: "conversationId, participants, and message are required" },
        { status: 400 }
      );
    }
    
    // Valida que a conversationId corresponde aos participantes
    if (participants.length !== 2) {
      return NextResponse.json(
        { error: "Exactly 2 participants are required" },
        { status: 400 }
      );
    }
    const expectedId = getConversationId(participants[0], participants[1]);
    if (conversationId !== expectedId) {
      return NextResponse.json(
        { error: "Invalid conversationId for these participants" },
        { status: 400 }
      );
    }
    
    const updatedConversation = await addMessage(
      conversationId,
      participants,
      {
        ...message,
        timestamp: Date.now(),
      }
    );
    
    // Envia notificação para o destinatário (o outro participante)
    // Assumimos que o primeiro participante é quem enviou (pode ser melhorado)
    // Ou podemos adicionar senderAddress no body da requisição
    const senderAddressFromBody = body.senderAddress;
    const senderAddress = senderAddressFromBody || participants[0];
    
    const recipientAddress = participants.find(p => 
      p.toLowerCase() !== senderAddress?.toLowerCase()
    ) || participants[1];
    
    if (recipientAddress && recipientAddress !== senderAddress) {
      try {
        const recipientFid = await getFidByAddress(recipientAddress);
        if (recipientFid) {
          // Envia notificação via Farcaster
          const notificationResult = await sendFrameNotification({
            fid: recipientFid,
            title: "💬 Nova mensagem no ChatMint",
            body: `${message.sender}: ${message.text.slice(0, 50)}${message.text.length > 50 ? '...' : ''}`,
          });
          
          if (notificationResult.state === "success") {
            console.log(`Notificação enviada para FID ${recipientFid}`);
          } else if (notificationResult.state === "no_token") {
            console.log(`Usuário ${recipientFid} não tem token de notificação registrado`);
          }
        } else {
          console.log(`FID não encontrado para endereço ${recipientAddress}`);
        }
      } catch (error) {
        console.error("Error sending notification:", error);
        // Não falha a requisição se a notificação falhar
      }
    }
    
    return NextResponse.json({
      success: true,
      conversation: updatedConversation,
    });
  } catch (error) {
    console.error("Error adding message:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}

