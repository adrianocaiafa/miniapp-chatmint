"use client";
import { useMiniApp } from "@/contexts/miniapp-context";
import { sdk } from "@farcaster/frame-sdk";
import { useState, useEffect } from "react";
import { useAccount, useConnect, useSignMessage, useWriteContract, useWaitForTransactionReceipt } from "wagmi";
import { parseAbi } from "viem";

// ENDEREÇO DO CONTRATO (depois do deploy no Remix, troca aqui!)
const CONTRACT_ADDRESS = '0x0000000000000000000000000000000000000000'; // ← Placeholder

const ABI = parseAbi([
  'function mintConversation(address[] participants, bytes[] signatures, string conversationJson) external',
]);

export default function Home() {
  const { context, isMiniAppReady } = useMiniApp();
  const [isAddingMiniApp, setIsAddingMiniApp] = useState(false);
  const [addMiniAppMessage, setAddMiniAppMessage] = useState<string | null>(null);

  // Chat state
  const [messages, setMessages] = useState<{ sender: string; text: string; time: string }[]>([]);
  const [input, setInput] = useState('');
  const [otherAddress, setOtherAddress] = useState('');
  const [showMint, setShowMint] = useState(false);
  const [conversationCode, setConversationCode] = useState<string>('');
  const [showImportDialog, setShowImportDialog] = useState(false);
  const [importCode, setImportCode] = useState('');
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [isPolling, setIsPolling] = useState(false);
  
  // Wallet connection hooks
  const { address, isConnected, isConnecting } = useAccount();
  const { connect, connectors } = useConnect();
  const { signMessageAsync } = useSignMessage();
  const { writeContract, data: hash, isPending } = useWriteContract();
  const { isLoading: isConfirming, isSuccess: isConfirmed } = useWaitForTransactionReceipt({
    hash,
  });
  
  // Auto-connect wallet when miniapp is ready
  useEffect(() => {
    if (isMiniAppReady && !isConnected && !isConnecting && connectors.length > 0) {
      const farcasterConnector = connectors.find(c => c.id === 'farcaster');
      if (farcasterConnector) {
        connect({ connector: farcasterConnector });
      }
    }
  }, [isMiniAppReady, isConnected, isConnecting, connectors, connect]);
  
  // Extract user data from context
  const user = context?.user;
  // Use connected wallet address if available, otherwise fall back to user custody/verification
  const walletAddress = address || user?.custody || user?.verifications?.[0] || "0x1e4B...605B";
  const displayName = user?.displayName || user?.username || "User";
  const username = user?.username || "@user";
  const pfpUrl = user?.pfpUrl;
  // Tenta obter FID de múltiplas fontes
  const userFid = user?.fid || context?.user?.fid || context?.client?.fid || context?.user?.id;

  // Registra FID + endereço quando disponível
  useEffect(() => {
    if (walletAddress && walletAddress.startsWith('0x') && walletAddress.length === 42) {
      if (userFid && typeof userFid === 'number') {
        fetch('/api/users/register', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            address: walletAddress,
            fid: userFid,
          }),
        }).catch(error => {
          console.error('Erro ao registrar FID:', error);
        });
      }
    }
  }, [walletAddress, userFid]);
  
  // Gera conversationId quando ambos endereços estão presentes
  useEffect(() => {
    if (address && otherAddress && otherAddress.startsWith('0x') && otherAddress.length === 42) {
      const sorted = [address.toLowerCase(), otherAddress.toLowerCase()].sort();
      const combined = sorted.join('|');
      const id = Buffer.from(combined).toString('base64').slice(0, 32);
      setConversationId(id);
      setIsPolling(true);
    } else {
      setConversationId(null);
      setIsPolling(false);
    }
  }, [address, otherAddress]);

  // Polling para buscar novas mensagens
  useEffect(() => {
    if (!conversationId || !isPolling) return;

    const fetchMessages = async () => {
      try {
        const response = await fetch(`/api/conversations?conversationId=${conversationId}`);
        if (response.ok) {
          const data = await response.json();
          if (data.messages && Array.isArray(data.messages)) {
            setMessages(data.messages);
            if (data.messages.length >= 1) {
              setShowMint(true);
            }
          }
        }
      } catch (error) {
        console.error('Erro ao buscar mensagens:', error);
      }
    };

    fetchMessages();
    const interval = setInterval(fetchMessages, 2000);
    return () => clearInterval(interval);
  }, [conversationId, isPolling]);

  // Format wallet address to show first 6 and last 4 characters
  // Mostra o botão de mint quando há pelo menos 1 mensagem
  useEffect(() => {
    if (messages.length >= 1) {
      setShowMint(true);
    }
  }, [messages.length]);

  // Efeito para mostrar alerta quando a transação for confirmada
  useEffect(() => {
    if (isConfirmed && hash) {
      alert(`✅ NFT mintado com sucesso!\n\nTransação: ${hash}\n\nSua conversa foi selada na blockchain Celo!`);
    }
  }, [isConfirmed, hash]);

  // Format wallet address to show first 6 and last 4 characters
  const formatAddress = (address: string) => {
    if (!address || address.length < 10) return address;
    return `${address.slice(0, 6)}...${address.slice(-4)}`;
  };

  const addMessage = async () => {
    if (!input.trim()) return;
    if (!conversationId || !address || !otherAddress) {
      alert('Configure o endereço do parceiro antes de enviar mensagens');
      return;
    }

    const newMessage = {
      sender: address.slice(0, 6) + '...' || displayName,
      text: input,
      time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    };

    setMessages((prev) => [...prev, newMessage]);
    setInput('');
    
    if (conversationCode) setConversationCode('');

    try {
      await fetch('/api/conversations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          conversationId,
          participants: [address, otherAddress],
          message: newMessage,
          senderAddress: address,
        }),
      });
    } catch (error) {
      console.error('Erro ao enviar mensagem:', error);
    }
  };

  const generateShareCode = () => {
    if (!messages || messages.length === 0) {
      alert('Adicione mensagens antes de compartilhar');
      return;
    }
    if (!otherAddress || !address) {
      alert('Digite o endereço do parceiro antes de compartilhar');
      return;
    }
    
    const conversationData = {
      messages,
      participants: [address!, otherAddress],
      timestamp: Date.now(),
    };
    
    const code = Buffer.from(JSON.stringify(conversationData)).toString('base64');
    setConversationCode(code);
    navigator.clipboard.writeText(code).then(() => {
      alert('✅ Código da conversa copiado! Compartilhe com seu parceiro.');
    });
  };

  const importConversation = () => {
    if (!importCode.trim()) {
      alert('Digite o código da conversa');
      return;
    }
    
    try {
      const decoded = Buffer.from(importCode, 'base64').toString('utf8');
      const conversationData = JSON.parse(decoded);
      
      if (!conversationData.messages || !Array.isArray(conversationData.messages)) {
        throw new Error('Código inválido');
      }
      
      const participants = conversationData.participants || [];
      const isParticipant = participants.some((p: string) => 
        p.toLowerCase() === address?.toLowerCase()
      );
      
      if (!isParticipant && address) {
        alert('⚠️ Você não está nos participantes desta conversa. Verifique o código.');
        return;
      }
      
      setMessages(conversationData.messages);
      if (participants.length === 2) {
        const partner = participants.find((p: string) => 
          p.toLowerCase() !== address?.toLowerCase()
        );
        if (partner) setOtherAddress(partner);
      }
      
      setShowImportDialog(false);
      setImportCode('');
      alert('✅ Conversa importada com sucesso!');
    } catch (error) {
      console.error('Erro ao importar:', error);
      alert('❌ Código inválido. Verifique e tente novamente.');
    }
  };

  const sealAndMint = async () => {
    if (!otherAddress || !otherAddress.startsWith('0x') || otherAddress.length !== 42) {
      alert('Por favor, digite um endereço Celo válido do parceiro');
      return;
    }

    if (otherAddress.toLowerCase() === address?.toLowerCase()) {
      alert('O endereço do parceiro não pode ser o mesmo que o seu endereço');
      return;
    }

    if (messages.length === 0) {
      alert('Adicione pelo menos uma mensagem antes de mintar');
      return;
    }

    try {
      const conversationData = {
        messages,
        participants: [address!, otherAddress],
        timestamp: Date.now(),
      };
      const convJson = JSON.stringify(conversationData);
      // Gera hash da conversa para assinatura
      const messageHash = `0x${Buffer.from(convJson, 'utf8').toString('hex')}` as `0x${string}`;

      const signature = await signMessageAsync({ message: messageHash });
      const signatures = [signature];

      // Envia transação para mintar NFT da conversa
      writeContract({
        address: CONTRACT_ADDRESS as `0x${string}`,
        abi: ABI,
        functionName: 'mintConversation',
        args: [[address! as `0x${string}`, otherAddress as `0x${string}`], signatures, convJson],
      });
    } catch (error: any) {
      console.error('Erro no mint:', error);
      const errorMessage = error?.shortMessage || error?.message || 'Transação cancelada';
      if (!errorMessage.includes('cancelado') && !errorMessage.includes('rejeitado')) {
        alert('Erro ao mintar: ' + errorMessage);
      }
    }
  };

  const isMinting = isPending || isConfirming;

  // Helper function for address formatting

  if (!isMiniAppReady) {
    return (
      <main className="flex-1">
        <section className="flex items-center justify-center min-h-screen bg-gradient-to-br from-blue-50 to-indigo-100">
          <div className="w-full max-w-md mx-auto p-8 text-center">
            <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600 mx-auto mb-4"></div>
            <p className="text-gray-600">Loading...</p>
          </div>
        </section>
      </main>
    );
  }
  
  return (
    <main className="flex-1">
      <section className="flex items-center justify-center min-h-screen bg-gradient-to-br from-blue-50 to-indigo-100">
        <div className="w-full max-w-md mx-auto p-8 text-center">
          {/* Welcome Header */}
          <h1 className="text-4xl font-bold text-gray-900 mb-4">
            Welcome
          </h1>
          
          {/* Status Message */}
          <p className="text-lg text-gray-600 mb-6">
            You are signed in!
          </p>
          
          {/* User Wallet Address */}
          <div className="mb-8">
            <div className="bg-white/20 backdrop-blur-sm px-4 py-3 rounded-lg">
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs text-gray-600 font-medium">Wallet Status</span>
                <div className={`flex items-center gap-1 text-xs ${
                  isConnected ? 'text-green-600' : isConnecting ? 'text-yellow-600' : 'text-gray-500'
                }`}>
                  <div className={`w-2 h-2 rounded-full ${
                    isConnected ? 'bg-green-500' : isConnecting ? 'bg-yellow-500' : 'bg-gray-400'
                  }`}></div>
                  {isConnected ? 'Connected' : isConnecting ? 'Connecting...' : 'Disconnected'}
                </div>
              </div>
              <p className="text-sm text-gray-700 font-mono">
                {formatAddress(walletAddress)}
              </p>
            </div>
          </div>
          
          {/* User Profile Section */}
          <div className="mb-8">
            {/* Profile Avatar */}
            <div className="w-20 h-20 mx-auto mb-4 bg-gradient-to-br from-yellow-400 to-orange-500 rounded-full flex items-center justify-center overflow-hidden">
              {pfpUrl ? (
                <img 
                  src={pfpUrl} 
                  alt="Profile" 
                  className="w-full h-full object-cover rounded-full"
                />
              ) : (
                <div className="w-16 h-16 bg-gray-800 rounded-full flex items-center justify-center">
                  <div className="w-3 h-3 bg-green-400 rounded-full"></div>
                </div>
              )}
            </div>
            
            {/* Profile Info */}
            <div>
              <h2 className="text-xl font-semibold text-gray-900 mb-1">
                {displayName}
              </h2>
              <p className="text-gray-500">
                {username.startsWith('@') ? username : `@${username}`}
              </p>
            </div>
          </div>
          
          {/* Add Miniapp Button */}
          <div className="mb-6">
            <button
              onClick={async () => {
                if (isAddingMiniApp) return;
                
                setIsAddingMiniApp(true);
                setAddMiniAppMessage(null);
                
                try {
                  const result = await sdk.actions.addMiniApp();
                  if (result.added) {
                    setAddMiniAppMessage("✅ Miniapp added successfully!");
                  } else {
                    setAddMiniAppMessage("ℹ️ Miniapp was not added (user declined or already exists)");
                  }
                } catch (error: any) {
                  console.error('Add miniapp error:', error);
                  if (error?.message?.includes('domain')) {
                    setAddMiniAppMessage("⚠️ This miniapp can only be added from its official domain");
                  } else {
                    setAddMiniAppMessage("❌ Failed to add miniapp. Please try again.");
                  }
                } finally {
                  setIsAddingMiniApp(false);
                }
              }}
              disabled={isAddingMiniApp}
              className="w-full bg-blue-600 hover:bg-blue-700 disabled:bg-blue-400 text-white font-medium py-3 px-6 rounded-lg transition-colors duration-200 flex items-center justify-center gap-2"
            >
              {isAddingMiniApp ? (
                <>
                  <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-white"></div>
                  Adding...
                </>
              ) : (
                <>
                  <span>📱</span>
                  Add Miniapp
                </>
              )}
            </button>
            
            {/* Add Miniapp Status Message */}
            {addMiniAppMessage && (
              <div className="mt-3 p-3 bg-white/30 backdrop-blur-sm rounded-lg">
                <p className="text-sm text-gray-700">{addMiniAppMessage}</p>
              </div>
            )}
          </div>
        </div>
      </section>
    </main>
  );
}
