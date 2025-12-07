import { NextResponse } from "next/server";
import { setAddressToFidMapping } from "@/lib/memory-store";

// POST - Registrar FID + endereço do usuário
export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { address, fid } = body;
    
    if (!address || !fid) {
      return NextResponse.json(
        { error: "address and fid are required" },
        { status: 400 }
      );
    }
    
    // Valida endereço
    if (!address.startsWith('0x') || address.length !== 42) {
      return NextResponse.json(
        { error: "Invalid address format" },
        { status: 400 }
      );
    }
    
    // Registra mapeamento
    await setAddressToFidMapping(address, fid);
    
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Error registering user:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}

