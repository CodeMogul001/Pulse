import {
  Connection,
  PublicKey,
  SystemProgram,
  Transaction,
  TransactionInstruction,
  clusterApiUrl,
} from '@solana/web3.js';
import { ParticipationFeeBreakdown } from './communityAmm';

export const PULSE_MARKETS_PROGRAM_ID = new PublicKey(
  'PuLsEMkt11111111111111111111111111111111111'
);

// Non-custodial platform treasury address receiving 20% of community participation fees
export const PULSE_PLATFORM_TREASURY = new PublicKey(
  '11111111111111111111111111111111'
);

export const PYTH_SOLANA_FEEDS = {
  SOL: '0xef0d8b6fda2ceba41da15d4095d1da392a0d2f8ed0c6c7bc0f4cfac8c280b56d',
  BTC: '0xe62df6c8b4a85fe1a67db44dc12de5db330f7ac66b72dc658afedf0f4a415b43',
  ETH: '0xff61491a931112ddf1bd8147cd1b641375f79f5825126d665480874634fd0ace',
} as const;

function deterministicSeedBytes(parts: string[]): Uint8Array {
  const bytes = new Uint8Array(32);
  let hash = 0x811c9dc5;
  const joined = parts.join(':');
  for (let i = 0; i < 32; i++) {
    const ch = joined.charCodeAt(i % Math.max(1, joined.length));
    hash = Math.imul(hash ^ ch ^ (i * 31), 0x01000193);
    bytes[i] = (hash >>> 0) & 0xff;
  }
  return bytes;
}

export function deriveMarketPda(creatorAddress: string, marketId: string): PublicKey {
  return new PublicKey(deterministicSeedBytes(['market', creatorAddress, marketId]));
}

export function deriveConvictionPda(marketId: string, walletAddress: string): PublicKey {
  return new PublicKey(deterministicSeedBytes(['conviction', marketId, walletAddress]));
}

export async function findMarketProgramAddress(
  creatorAddress: string,
  marketId: string
): Promise<PublicKey> {
  const encoder = new TextEncoder();
  try {
    const creator = new PublicKey(creatorAddress);
    const [pda] = await PublicKey.findProgramAddress(
      [encoder.encode('market'), creator.toBytes(), encoder.encode(marketId.slice(0, 32))],
      PULSE_MARKETS_PROGRAM_ID
    );
    return pda;
  } catch {
    const [pda] = await PublicKey.findProgramAddress(
      [encoder.encode('market'), encoder.encode(marketId.slice(0, 32))],
      PULSE_MARKETS_PROGRAM_ID
    );
    return pda;
  }
}

export async function findConvictionProgramAddress(
  marketId: string,
  walletAddress: string
): Promise<PublicKey> {
  const encoder = new TextEncoder();
  try {
    const wallet = new PublicKey(walletAddress);
    const [pda] = await PublicKey.findProgramAddress(
      [encoder.encode('conviction'), encoder.encode(marketId.slice(0, 24)), wallet.toBytes()],
      PULSE_MARKETS_PROGRAM_ID
    );
    return pda;
  } catch {
    const [pda] = await PublicKey.findProgramAddress(
      [encoder.encode('conviction'), encoder.encode(marketId.slice(0, 24))],
      PULSE_MARKETS_PROGRAM_ID
    );
    return pda;
  }
}

function isValidBase58Pubkey(addr: string): boolean {
  try {
    new PublicKey(addr);
    return true;
  } catch {
    return false;
  }
}

/**
 * Builds an atomic, non-custodial Solana transaction for entering a Community Market:
 * 1) SystemProgram.transfer (80% of ~$0.10 SOL fee -> Creator wallet)
 * 2) SystemProgram.transfer (20% of ~$0.10 SOL fee -> Platform treasury)
 * 3) Memo / Anchor instruction payload recording outcome + optional conviction thesis
 */
export async function buildNonCustodialEntryTransaction(params: {
  participantAddress: string;
  creatorAddress: string;
  marketId: string;
  outcomeIndex: number;
  stakeUsd: number;
  fee: ParticipationFeeBreakdown;
  convictionNote?: string;
}): Promise<Transaction> {
  const participant = new PublicKey(params.participantAddress);
  const creator = isValidBase58Pubkey(params.creatorAddress)
    ? new PublicKey(params.creatorAddress)
    : PULSE_PLATFORM_TREASURY;

  const connection = new Connection(clusterApiUrl('mainnet-beta'), 'confirmed');
  const { blockhash } = await connection.getLatestBlockhash('confirmed');

  const tx = new Transaction({
    feePayer: participant,
    recentBlockhash: blockhash,
  });

  if (params.fee.creatorFeeLamports > 0) {
    tx.add(
      SystemProgram.transfer({
        fromPubkey: participant,
        toPubkey: creator,
        lamports: params.fee.creatorFeeLamports,
      })
    );
  }

  if (params.fee.platformFeeLamports > 0) {
    tx.add(
      SystemProgram.transfer({
        fromPubkey: participant,
        toPubkey: PULSE_PLATFORM_TREASURY,
        lamports: params.fee.platformFeeLamports,
      })
    );
  }

  // SPL Memo v2 proof-of-entry instruction for transparent on-chain indexing
  const memoProgramId = new PublicKey('MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr');
  const memoPayload = JSON.stringify({
    app: 'pulse',
    action: 'enter_market',
    marketId: params.marketId,
    outcome: params.outcomeIndex,
    stakeUsd: params.stakeUsd,
    feeSol: Number(params.fee.totalFeeSol.toFixed(6)),
    conviction: params.convictionNote?.slice(0, 120) || undefined,
  });

  tx.add(
    new TransactionInstruction({
      keys: [{ pubkey: participant, isSigner: true, isWritable: false }],
      programId: memoProgramId,
      data: Buffer.from(memoPayload, 'utf8'),
    })
  );

  return tx;
}
