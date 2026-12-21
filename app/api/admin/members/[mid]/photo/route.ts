import { NextResponse } from "next/server";
import { isOrganiser } from "@/lib/admin";
import { setMemberPhoto } from "@/lib/photo-route";
import { safe } from "@/lib/interact/http";

type Ctx = { params: Promise<{ mid: string }> };
const deny = () => NextResponse.json({ error: "Organisers only." }, { status: 403 });

/** Staff: set or remove a member's headshot (shown on their speaker profile). */
export const POST = safe(async (req: Request, { params }: Ctx) => (await isOrganiser(req)) ? setMemberPhoto((await params).mid, req) : deny());
export const DELETE = safe(async (req: Request, { params }: Ctx) => (await isOrganiser(req)) ? setMemberPhoto((await params).mid, null) : deny());
