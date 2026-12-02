import { createRequire as createSandboxRequire } from "node:module";
import express from "express"
import crypto from "crypto"
import cors from "cors"
import { createClient } from "@supabase/supabase-js"
const app = express()
import Stripe from "stripe"
const liveKey = process.env.STRIPE_SECRET_KEY || ""
const stripe = /^(sk|rk)_live_/.test(liveKey) ? new Stripe(liveKey) : null

app.use("/api/shared-live/summary", cors({origin: "https://telehub.to", methods: ["POST", "OPTIONS"], allowedHeaders: ["Content-Type"]}))
app.use(cors({
  origin: "*",
  methods: ["GET", "POST", "OPTIONS"],
  allowedHeaders: ["Content-Type", "Authorization"],
}))

app.use((req, res, next) => {
  if (
    req.path === "/api/nowpayments/ipn" ||
    req.path === "/api/nowpayments/guest-ipn" ||
    req.path === "/api/stripe/webhook" || req.path === "/api/sandbox/webhook"
  ) {
    return next()
  }

  express.json()(req, res, next)
})

const supabase = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY
)

const OLD_DOMAIN = "followers.com"
const NEW_DOMAIN = "autobotssales.com"

function migrateOldDomain(value) {
  return String(value || "").replaceAll(OLD_DOMAIN, NEW_DOMAIN)
}

const APP_BASE_URL = migrateOldDomain(
  process.env.APP_BASE_URL || `https://${NEW_DOMAIN}`
).replace(/\/+$/, "")

const BACKEND_BASE_URL = migrateOldDomain(
  process.env.BACKEND_BASE_URL || ""
).replace(/\/+$/, "")

function getBearerToken(req) {
  const authHeader = req.headers.authorization || ""
  return authHeader.startsWith("Bearer ") ? authHeader.slice(7) : null
}

async function requireUser(req, res) {
  const token = getBearerToken(req)

  if (!token) {
    res.status(401).json({ error: "Missing auth token" })
    return null
  }

  const {
    data: { user },
    error,
  } = await supabase.auth.getUser(token)

  if (error || !user) {
    res.status(401).json({ error: "Invalid auth token" })
    return null
  }

  return user
}




const requireSandbox = createSandboxRequire(import.meta.url);

// Independent sandbox integration (test only).
const independentSandbox = (() => {
const bridge = (() => {
const crypto=requireSandbox('node:crypto');
function mac(secret, purpose, timestamp, body){return crypto.createHmac('sha256',secret).update(JSON.stringify([purpose,timestamp,body])).digest('hex');}
function headers(secret,purpose,body){const timestamp=String(Date.now());return {'Content-Type':'application/json','X-Bridge-Time':timestamp,'X-Bridge-Signature':mac(secret,purpose,timestamp,body)};}
function verify(req,secret,purpose){const t=req.get('X-Bridge-Time'),s=req.get('X-Bridge-Signature');if(!/^\d{13}$/.test(t||'')||Math.abs(Date.now()-Number(t))>300000||! /^[a-f0-9]{64}$/.test(s||''))return false;return crypto.timingSafeEqual(Buffer.from(s,'hex'),Buffer.from(mac(secret,purpose,t,req.body),'hex'));}
function origin(value){try{const u=new URL(value);return u.protocol==='https:'&&u.href===u.origin+'/'?u.origin:null;}catch{return null;}}
return {headers,verify,origin};

})();
'use strict';
const crypto=requireSandbox('node:crypto');

// Sandbox only. No database writes; restart clears simulated orders.
function mount(app,requireUser,env=process.env){
 const base=bridge.origin(env.SHARED_SANDBOX_BASE_URL), secret=env.SHARED_BRIDGE_SECRET;
 const testers=new Set(String(env.SHARED_SANDBOX_TEST_USER_IDS||'').split(',').map(s=>s.trim()).filter(Boolean));
 const enabled=Boolean(base&&secret?.length>=32&&testers.size&&env.SHARED_SANDBOX_ENABLED==='true'&&env.STRIPE_LIVE_ENABLED==='false');
 const orders=new Map(); const prefix='/api/bridge-sandbox';
 const packages=new Map([['wallet_silver_5',500],['wallet_gold_10',1000],['wallet_sponsor_100',10000]]); const legacyIds=new Map([['credits_500','wallet_silver_5'],['wallet_silver','wallet_silver_5'],['silver','wallet_silver_5'],['credits_1000','wallet_gold_10'],['wallet_gold','wallet_gold_10'],['gold','wallet_gold_10'],['credits_10000','wallet_sponsor_100'],['wallet_sponsor','wallet_sponsor_100'],['sponsor','wallet_sponsor_100']]);
 const guard=(req,res,next)=>enabled?next():res.sendStatus(503);
 app.get(prefix+'/packages',async(req,res)=>{try{if(!enabled)return res.json({sandboxAvailable:false,cardPaymentsAvailable:false});const r=await fetch(base+'/api/shared-sandbox/packages',{signal:AbortSignal.timeout(10000)});if(!r.ok)throw Error();const d=await r.json();return res.json({sandboxAvailable:d.sandboxAvailable===true,cardPaymentsAvailable:false,packages:d.packages});}catch{return res.status(503).json({sandboxAvailable:false,cardPaymentsAvailable:false});}});
 app.post(prefix+'/checkout',guard,async(req,res)=>{
  let stage='authenticate';
  try {
   const u=await requireUser(req,res);
   if(!u){console.warn('[bridge sandbox] authentication rejected');return;}
   if(!testers.has(u.id)){console.warn('[bridge sandbox] test account not allowlisted');return res.sendStatus(403);}
   const requestedId=req.body?.packageId; const packageId=legacyIds.get(requestedId) || requestedId;
   if(!packages.has(packageId)){console.warn('[bridge sandbox] invalid package');return res.sendStatus(400);}
   if(orders.size>=1000){console.warn('[bridge sandbox] test order limit reached');return res.sendStatus(503);}
   const orderId='test_'+crypto.randomUUID(),body={orderId,userId:u.id,packageId};
   const order={...body,cents:packages.get(packageId),paid:false};orders.set(orderId,order);
   stage='upstream_request';console.info('[bridge sandbox] authenticated; requesting test checkout', {orderId,packageId});
   const r=await fetch(base+'/api/shared-sandbox/checkout',{method:'POST',headers:bridge.headers(secret,'create',body),body:JSON.stringify(body),signal:AbortSignal.timeout(20000)});
   console.info('[bridge sandbox] upstream response',{orderId,status:r.status});
   if(!r.ok)throw Error();
   stage='upstream_response';const d=await r.json();const url=new URL(d.checkoutUrl);
   if(url.origin!=='https://telehub.to'||url.pathname!=='/checkout'||url.search||!new URLSearchParams(url.hash.slice(1)).get('token')||!d.sessionId?.startsWith('cs_test_'))throw Error();
   order.sessionId=d.sessionId;console.info('[bridge sandbox] checkout created',{orderId});return res.json({checkoutUrl:url.href});
  }catch(e){console.error('[bridge sandbox] checkout failed',{stage,timeout:e?.name==='TimeoutError'});return res.status(502).json({error:'Sandbox checkout failed'});}
 });
 app.post(prefix+'/notify',guard,(req,res)=>{if(!bridge.verify(req,secret,'notify'))return res.sendStatus(403);const b=req.body,o=orders.get(b.orderId);if(!o||!o.sessionId||b.test!==true||b.sessionId!==o.sessionId||b.userId!==o.userId||b.packageId!==o.packageId||b.cents!==o.cents)return res.sendStatus(409);o.paid=true;return res.json({received:true,simulated:true});});
 app.get(prefix+'/status',guard,async(req,res)=>{try{const u=await requireUser(req,res);if(!u)return;if(!testers.has(u.id))return res.sendStatus(403);const o=[...orders.values()].find(x=>x.sessionId===req.query.session&&x.userId===u.id);if(!o)return res.sendStatus(404);return res.json({paid:o.paid,testCredits:o.paid?o.cents:0});}catch{return res.sendStatus(500);}});
}
return {mount};

})();

independentSandbox.mount(app, requireUser);

async function requireAdmin(req, res) {
  const user = await requireUser(req, res)
  if (!user) return null

  const adminEmail = String(process.env.ADMIN_EMAIL || "").trim().toLowerCase()
  const userEmail = String(user.email || "").trim().toLowerCase()

  if (!adminEmail || userEmail !== adminEmail) {
    res.status(403).json({ error: "Admin access required" })
    return null
  }

  return user
}


async function reserveNextProductCode({ productSlug, userId, orderId }) {
  const { data: availableCode, error: codeErr } = await supabase
    .from("product_codes")
    .select("*")
    .eq("product_slug", productSlug)
    .eq("is_used", false)
    .order("id", { ascending: true })
    .limit(1)
    .single()

  if (codeErr || !availableCode) {
    return {
      ok: false,
      error: "No delivery code available",
      code: null,
    }
  }

  const { error: markCodeErr } = await supabase
    .from("product_codes")
    .update({
      is_used: true,
      used_by_user_id: userId,
      used_for_order_id: orderId,
      used_at: new Date().toISOString(),
    })
    .eq("id", availableCode.id)

  if (markCodeErr) {
    return {
      ok: false,
      error: "Failed to reserve delivery code",
      code: null,
    }
  }

  return {
    ok: true,
    error: null,
    code: availableCode.code_value,
  }
}


app.post("/api/support/request", async (req, res) => {
  try {
    const user = await requireUser(req, res)
    if (!user) return

    const rawOrderId = String(req.body.orderId || "").replace("order-", "").trim()
    const orderId = Number(rawOrderId)
    const requestType = String(req.body.requestType || "").trim().toLowerCase()

    const validTypes = ["refill", "cancel", "speed_up"]

    if (!Number.isInteger(orderId) || orderId <= 0) {
      return res.status(400).json({ error: "Invalid order ID" })
    }

    if (!validTypes.includes(requestType)) {
      return res.status(400).json({ error: "Invalid request type" })
    }

    const { data: order, error: orderErr } = await supabase
      .from("orders")
      .select("id, user_id, product_name, quantity, instagram_username")
      .eq("id", orderId)
      .eq("user_id", user.id)
      .single()

    if (orderErr || !order) {
      return res.status(404).json({ error: "Order not found" })
    }

    const { data, error } = await supabase
      .from("support_requests")
      .insert({
        user_id: user.id,
        order_id: order.id,
        request_type: requestType,
        status: "open",
        order_title: order.product_name,
        order_target: order.instagram_username,
        order_quantity: order.quantity,
      })
      .select()
      .single()

    if (error) {
      return res.status(500).json({
        error: "Failed to create support request",
        details: error.message,
      })
    }

    return res.json({
      success: true,
      request: data,
    })
  } catch (err) {
    return res.status(500).json({
      error: "Server error",
      details: String(err),
    })
  }
})

app.get("/api/admin/support-requests", async (req, res) => {
  try {
    const adminUser = await requireAdmin(req, res)
    if (!adminUser) return

    const status = String(req.query.status || "open").trim().toLowerCase()

    const query = supabase
      .from("support_requests")
      .select("*")
      .order("created_at", { ascending: false })

    if (status !== "all") {
      query.eq("status", status)
    }

    const { data, error } = await query

    if (error) {
      return res.status(500).json({
        error: "Failed to load support requests",
        details: error.message,
      })
    }

    return res.json(data || [])
  } catch (err) {
    return res.status(500).json({
      error: "Server error",
      details: String(err),
    })
  }
})

app.post("/api/admin/support-requests/:id/update", async (req, res) => {
  try {
    const adminUser = await requireAdmin(req, res)
    if (!adminUser) return

    const id = Number(req.params.id)
    const status = String(req.body.status || "").trim().toLowerCase()
    const adminNotes = String(req.body.adminNotes || "").trim()

    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: "Invalid request ID" })
    }

    if (!["open", "done", "ignored"].includes(status)) {
      return res.status(400).json({ error: "Invalid status" })
    }

    const { data: supportRequest, error: requestErr } = await supabase
      .from("support_requests")
      .select("*")
      .eq("id", id)
      .single()

    if (requestErr || !supportRequest) {
      return res.status(404).json({ error: "Support request not found" })
    }

    if (supportRequest.status !== "open" && status === "done") {
      return res.status(400).json({
        error: "This request has already been reviewed",
      })
    }

    let refundedCredits = 0
    let newBalance = null

    if (status === "done" && supportRequest.request_type === "cancel") {
      const { data: order, error: orderErr } = await supabase
        .from("orders")
        .select("id, user_id, amount, status")
        .eq("id", supportRequest.order_id)
        .single()

      if (orderErr || !order) {
        return res.status(404).json({ error: "Order not found" })
      }

      const refundAmount = Number(order.amount || 0)

      if (!Number.isFinite(refundAmount) || refundAmount <= 0) {
        return res.status(400).json({ error: "Invalid refund amount" })
      }

      const { data: existingRefund } = await supabase
        .from("credit_transactions")
        .select("id")
        .eq("user_id", order.user_id)
        .eq("type", "cancel_refund")
        .eq("related_order_id", order.id)
        .maybeSingle()

      if (existingRefund) {
        return res.status(400).json({
          error: "This order has already been refunded",
        })
      }

      const { data: wallet, error: walletErr } = await supabase
        .from("wallets")
        .select("credit_balance")
        .eq("user_id", order.user_id)
        .single()

      if (walletErr || !wallet) {
        return res.status(500).json({ error: "Wallet not found" })
      }

      newBalance = Number(wallet.credit_balance || 0) + refundAmount

      const { error: walletUpdateErr } = await supabase
        .from("wallets")
        .update({ credit_balance: newBalance })
        .eq("user_id", order.user_id)

      if (walletUpdateErr) {
        return res.status(500).json({
          error: "Failed to refund wallet",
          details: walletUpdateErr.message,
        })
      }

      const { error: txErr } = await supabase
        .from("credit_transactions")
        .insert({
          user_id: order.user_id,
          amount: refundAmount,
          type: "cancel_refund",
          related_order_id: order.id,
        })

      if (txErr) {
        return res.status(500).json({
          error: "Refund added, but failed to log transaction",
          details: txErr.message,
        })
      }

      await supabase
        .from("orders")
        .update({ status: "canceled" })
        .eq("id", order.id)

      refundedCredits = refundAmount
    }

    const { data, error } = await supabase
      .from("support_requests")
      .update({
        status,
        admin_notes: adminNotes || null,
        reviewed_at: status === "open" ? null : new Date().toISOString(),
        reviewed_by: status === "open" ? null : adminUser.id,
      })
      .eq("id", id)
      .select()
      .single()

    if (error || !data) {
      return res.status(500).json({
        error: "Failed to update support request",
        details: error?.message,
      })
    }

    return res.json({
      success: true,
      request: data,
      refundedCredits,
      newBalance,
    })
  } catch (err) {
    return res.status(500).json({
      error: "Server error",
      details: String(err),
    })
  }
})

app.post("/api/admin/codes/add", async (req, res) => {
  try {
    const adminUser = await requireAdmin(req, res)
    if (!adminUser) return

    const productSlug = String(req.body.productSlug || "").trim()
    const codes = Array.isArray(req.body.codes) ? req.body.codes : []

    if (!productSlug) {
      return res.status(400).json({ error: "Missing productSlug" })
    }

    const cleanCodes = codes
      .map((code) => String(code || "").trim())
      .filter(Boolean)

    if (cleanCodes.length === 0) {
      return res.status(400).json({ error: "No codes provided" })
    }

    const rows = cleanCodes.map((codeValue) => ({
      product_slug: productSlug,
      code_value: codeValue,
      is_used: false,
    }))

    const { error } = await supabase.from("product_codes").insert(rows)

    if (error) {
      return res.status(500).json({
        error: "Failed to add codes",
        details: error.message,
      })
    }

    return res.json({
      success: true,
      insertedCount: rows.length,
    })
  } catch (err) {
    return res.status(500).json({
      error: "Server error",
      details: String(err),
    })
  }
})

app.get("/api/admin/codes/list", async (req, res) => {
  try {
    const adminUser = await requireAdmin(req, res)
    if (!adminUser) return

    const productSlug = String(req.query.productSlug || "").trim()

    if (!productSlug) {
      return res.status(400).json({ error: "Missing productSlug" })
    }

    const { data, error } = await supabase
      .from("product_codes")
      .select("*")
      .eq("product_slug", productSlug)
      .order("is_used", { ascending: true })
      .order("id", { ascending: true })

    if (error) {
      return res.status(500).json({
        error: "Failed to load codes",
        details: error.message,
      })
    }

    return res.json(data || [])
  } catch (err) {
    return res.status(500).json({
      error: "Server error",
      details: String(err),
    })
  }
})

app.post("/api/admin/codes/delete/:id", async (req, res) => {
  try {
    const adminUser = await requireAdmin(req, res)
    if (!adminUser) return

    const id = Number(req.params.id)

    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: "Invalid code id" })
    }

    const { data: existing, error: existingErr } = await supabase
      .from("product_codes")
      .select("*")
      .eq("id", id)
      .single()

    if (existingErr || !existing) {
      return res.status(404).json({ error: "Code not found" })
    }

    if (existing.is_used) {
      return res.status(400).json({ error: "Cannot delete a used code" })
    }

    const { error } = await supabase
      .from("product_codes")
      .delete()
      .eq("id", id)

    if (error) {
      return res.status(500).json({
        error: "Failed to delete code",
        details: error.message,
      })
    }

    return res.json({ success: true })
  } catch (err) {
    return res.status(500).json({
      error: "Server error",
      details: String(err),
    })
  }
})



app.get("/api/wallet/balance", async (req, res) => {
  try {
    const user = await requireUser(req, res)
    if (!user) return

    const { data: wallet, error } = await supabase
      .from("wallets")
      .select("credit_balance")
      .eq("user_id", user.id)
      .single()

    if (error || !wallet) {
      return res.status(404).json({ error: "Wallet not found" })
    }

    return res.json({
      creditBalance: Number(wallet.credit_balance || 0),
      usdBalance: Number(wallet.credit_balance || 0) / 100,
    })
  } catch (err) {
    return res.status(500).json({
      error: "Server error",
      details: String(err),
    })
  }
})

app.post("/api/tasks/submit", async (req, res) => {
  try {
    const user = await requireUser(req, res)
    if (!user) return

    const {
      platform,
      taskTitle,
      rewardCredits,
      proofUrl,
    } = req.body

    const cleanPlatform = String(platform || "").trim()
    const cleanTaskTitle = String(taskTitle || "").trim()
    const cleanProofUrl = String(proofUrl || "").trim()
    const cleanRewardCredits = Number(rewardCredits)

    if (!cleanPlatform) {
      return res.status(400).json({ error: "Missing platform" })
    }

    if (!cleanTaskTitle) {
      return res.status(400).json({ error: "Missing taskTitle" })
    }

    if (!cleanProofUrl || !/^https?:\/\//i.test(cleanProofUrl)) {
      return res.status(400).json({ error: "Valid proof URL required" })
    }

    if (!Number.isInteger(cleanRewardCredits) || cleanRewardCredits <= 0) {
      return res.status(400).json({ error: "Invalid rewardCredits" })
    }

    const { data, error } = await supabase
      .from("task_submissions")
      .insert({
        user_id: user.id,
        platform: cleanPlatform,
        task_title: cleanTaskTitle,
        reward_credits: cleanRewardCredits,
        proof_url: cleanProofUrl,
        status: "pending",
      })
      .select()
      .single()

    if (error || !data) {
      return res.status(500).json({
        error: "Failed to save task submission",
        details: error?.message || "Unknown error",
      })
    }

    return res.json({
      success: true,
      submission: data,
    })
  } catch (err) {
    console.error("task submit fatal error:", err)
    return res.status(500).json({
      error: "Server error",
      details: String(err),
    })
  }
})



app.get("/api/admin/tasks/submissions", async (req, res) => {
  try {
    const adminUser = await requireAdmin(req, res)
    if (!adminUser) return

    const status = String(req.query.status || "pending").trim().toLowerCase()

    const validStatuses = ["pending", "approved", "rejected"]
    if (!validStatuses.includes(status)) {
      return res.status(400).json({ error: "Invalid status" })
    }

    const { data, error } = await supabase
      .from("task_submissions")
      .select("*")
      .eq("status", status)
      .order("created_at", { ascending: false })

    if (error) {
      return res.status(500).json({
        error: "Failed to load task submissions",
        details: error.message,
      })
    }

    return res.json(data || [])
  } catch (err) {
    console.error("admin submissions fatal error:", err)
    return res.status(500).json({
      error: "Server error",
      details: String(err),
    })
  }
})


app.post("/api/admin/tasks/:id/approve", async (req, res) => {
  try {
    const adminUser = await requireAdmin(req, res)
    if (!adminUser) return

    const submissionId = Number(req.params.id)

    if (!Number.isInteger(submissionId) || submissionId <= 0) {
      return res.status(400).json({ error: "Invalid submission id" })
    }

    const { data: submission, error: submissionErr } = await supabase
      .from("task_submissions")
      .select("*")
      .eq("id", submissionId)
      .single()

    if (submissionErr || !submission) {
      return res.status(404).json({ error: "Submission not found" })
    }

    if (submission.status !== "pending") {
      return res.status(400).json({ error: "Submission is not pending" })
    }

    const { data: wallet, error: walletErr } = await supabase
      .from("wallets")
      .select("credit_balance")
      .eq("user_id", submission.user_id)
      .single()

    if (walletErr || !wallet) {
      return res.status(500).json({ error: "Wallet not found" })
    }

    const newBalance = Number(wallet.credit_balance || 0) + Number(submission.reward_credits || 0)

    const { error: updateWalletErr } = await supabase
      .from("wallets")
      .update({ credit_balance: newBalance })
      .eq("user_id", submission.user_id)

    if (updateWalletErr) {
      return res.status(500).json({
        error: "Failed to update wallet",
        details: updateWalletErr.message,
      })
    }

    const { error: txErr } = await supabase
      .from("credit_transactions")
      .insert({
        user_id: submission.user_id,
        amount: submission.reward_credits,
        type: "task_reward",
      })

    if (txErr) {
      return res.status(500).json({
        error: "Failed to log credit transaction",
        details: txErr.message,
      })
    }

    const { data: updatedSubmission, error: updateSubmissionErr } = await supabase
      .from("task_submissions")
      .update({
        status: "approved",
        reviewed_by: adminUser.id,
        reviewed_at: new Date().toISOString(),
      })
      .eq("id", submission.id)
      .eq("status", "pending")
      .select()
      .single()

    if (updateSubmissionErr || !updatedSubmission) {
      return res.status(500).json({
        error: "Failed to mark submission approved",
        details: updateSubmissionErr?.message || "Unknown error",
      })
    }

    return res.json({
      success: true,
      submission: updatedSubmission,
      newBalance,
    })
  } catch (err) {
    console.error("approve task fatal error:", err)
    return res.status(500).json({
      error: "Server error",
      details: String(err),
    })
  }
})



app.post("/api/admin/tasks/:id/reject", async (req, res) => {
  try {
    const adminUser = await requireAdmin(req, res)
    if (!adminUser) return

    const submissionId = Number(req.params.id)
    const adminNotes = String(req.body.adminNotes || "").trim()

    if (!Number.isInteger(submissionId) || submissionId <= 0) {
      return res.status(400).json({ error: "Invalid submission id" })
    }

    const { data: updatedSubmission, error } = await supabase
      .from("task_submissions")
      .update({
        status: "rejected",
        admin_notes: adminNotes || null,
        reviewed_by: adminUser.id,
        reviewed_at: new Date().toISOString(),
      })
      .eq("id", submissionId)
      .eq("status", "pending")
      .select()
      .single()

    if (error || !updatedSubmission) {
      return res.status(404).json({
        error: "Pending submission not found or already reviewed",
        details: error?.message,
      })
    }

    return res.json({
      success: true,
      submission: updatedSubmission,
    })
  } catch (err) {
    console.error("reject task fatal error:", err)
    return res.status(500).json({
      error: "Server error",
      details: String(err),
    })
  }
})


// Credit / wallet top-up packages
const PRODUCTS = {
  // =========================
  // Instagram
  // =========================

  "instagram-followers": {
    name: "Instagram Followers",
    unitPriceUsd: 0.02,
    minQty: 100,
    maxQty: 100000,
    unitLabel: "followers",
    platformLabel: "Instagram",
    returnPath: "/order/instagram-followers",
    inputType: "instagram_username",
    inputLabel: "Instagram username",
    inputPlaceholder: "your_username",
    pricingModel: "per_unit",
  },

  "instagram-likes": {
    name: "Instagram Likes",
    unitPriceUsd: 0.01,
    minQty: 200,
    maxQty: 100000,
    unitLabel: "likes",
    platformLabel: "Instagram",
    returnPath: "/order/instagram-likes",
    inputType: "instagram_post_url",
    inputLabel: "Instagram post URL",
    inputPlaceholder: "https://instagram.com/p/your_post",
    pricingModel: "per_unit",
  },

  "instagram-reposts": {
    name: "Instagram Reposts",
    unitPriceUsd: 0.02,
    minQty: 50,
    maxQty: 10000,
    unitLabel: "reposts",
    platformLabel: "Instagram",
    returnPath: "/order/instagram-reposts",
    inputType: "instagram_post_url",
    inputLabel: "Instagram post URL",
    inputPlaceholder: "https://instagram.com/p/your_post",
    pricingModel: "per_unit",
  },

  "instagram-shares": {
    name: "Instagram Shares",
    unitPriceUsd: 0.02,
    minQty: 50,
    maxQty: 1000000,
    unitLabel: "shares",
    platformLabel: "Instagram",
    returnPath: "/order/instagram-shares",
    inputType: "instagram_post_url",
    inputLabel: "Instagram post URL",
    inputPlaceholder: "https://instagram.com/p/your_post",
    pricingModel: "per_unit",
  },

  // =========================
  // Guns.lol
  // =========================

  "gunslol-views": {
    name: "Guns.lol Views",
    unitPriceUsd: 0.0125,
    minQty: 100,
    maxQty: 100000,
    unitLabel: "views",
    platformLabel: "Guns.lol",
    returnPath: "/order/gunslol-views",
    inputType: "profile_url",
    inputLabel: "Guns.lol profile URL",
    inputPlaceholder: "https://guns.lol/yourname",
    pricingModel: "per_unit",
  },

  // =========================
  // Discord Members
  // =========================

  "discord-offline-members": {
    name: "Discord Offline Members",
    unitPriceUsd: 0.01,
    minQty: 100,
    maxQty: 10000,
    unitLabel: "members",
    platformLabel: "Discord",
    returnPath: "/order/discord-offline-members",
    inputType: "discord_invite",
    inputLabel: "Discord invite link",
    inputPlaceholder: "https://discord.gg/yourserver",
    pricingModel: "per_unit",
  },

  "discord-online-members": {
    name: "Discord Online Members",
    unitPriceUsd: 0.02,
    minQty: 100,
    maxQty: 10000,
    unitLabel: "members",
    platformLabel: "Discord",
    returnPath: "/order/discord-online-members",
    inputType: "discord_invite",
    inputLabel: "Discord invite link",
    inputPlaceholder: "https://discord.gg/yourserver",
    pricingModel: "per_unit",
  },

  "discord-premium-members": {
    name: "Premium Discord Members",
    unitPriceUsd: 0.03,
    minQty: 100,
    maxQty: 10000,
    unitLabel: "members",
    platformLabel: "Discord",
    returnPath: "/order/discord-premium-members",
    inputType: "discord_invite",
    inputLabel: "Discord invite link",
    inputPlaceholder: "https://discord.gg/yourserver",
    pricingModel: "per_unit",
  },

  "real-discord-members": {
    name: "Real Discord Members",
    unitPriceUsd: 0.04,
    minQty: 100,
    maxQty: 100000,
    unitLabel: "members",
    platformLabel: "Discord",
    returnPath: "/order/real-discord-members",
    inputType: "discord_invite",
    inputLabel: "Discord invite link",
    inputPlaceholder: "https://discord.gg/yourserver",
    pricingModel: "per_unit",
  },

  "discord-reactions": {
    name: "Discord Reactions",
    unitPriceUsd: 0.02,
    minQty: 100,
    maxQty: 10000,
    unitLabel: "reactions",
    platformLabel: "Discord",
    returnPath: "/order/discord-reactions",
    inputType: "discord_message_link",
    inputLabel: "Discord message link",
    inputPlaceholder: "https://discord.com/channels/...",
    pricingModel: "per_unit",
  },

  // =========================
  // YouTube
  // =========================

  "youtube-subscribers": {
    name: "YouTube Subscribers",
    unitPriceUsd: 0.01,
    minQty: 200,
    maxQty: 100000,
    unitLabel: "subscribers",
    platformLabel: "YouTube",
    returnPath: "/order/youtube-subscribers",
    inputType: "youtube_channel",
    inputLabel: "YouTube channel URL",
    inputPlaceholder: "https://youtube.com/@yourchannel",
    pricingModel: "per_unit",
  },

  "youtube-views": {
    name: "YouTube Views",
    unitPriceUsd: 0.004,
    minQty: 500,
    maxQty: 100000,
    unitLabel: "views",
    platformLabel: "YouTube",
    returnPath: "/order/youtube-views",
    inputType: "youtube_video",
    inputLabel: "YouTube video URL",
    inputPlaceholder: "https://youtube.com/watch?v=yourvideo",
    pricingModel: "per_unit",
  },

  "youtube-likes": {
    name: "YouTube Likes",
    unitPriceUsd: 0.005,
    minQty: 200,
    maxQty: 100000,
    unitLabel: "likes",
    platformLabel: "YouTube",
    returnPath: "/order/youtube-likes",
    inputType: "youtube_video",
    inputLabel: "YouTube video URL",
    inputPlaceholder: "https://youtube.com/watch?v=yourvideo",
    pricingModel: "per_unit",
  },

  "youtube-comment-likes": {
    name: "YouTube Comment Likes",
    unitPriceUsd: 0.005,
    minQty: 100,
    maxQty: 100000,
    unitLabel: "likes",
    platformLabel: "YouTube",
    returnPath: "/order/youtube-comment-likes",
    inputType: "youtube_comment",
    inputLabel: "YouTube comment link",
    inputPlaceholder: "https://youtube.com/comment/...",
    pricingModel: "per_unit",
  },

  // =========================
  // Twitch
  // =========================

  "twitch-followers": {
    name: "Twitch Followers",
    unitPriceUsd: 0.01,
    minQty: 100,
    maxQty: 50000,
    unitLabel: "followers",
    platformLabel: "Twitch",
    returnPath: "/order/twitch-followers",
    inputType: "twitch_username",
    inputLabel: "Twitch username",
    inputPlaceholder: "your_channel_name",
    pricingModel: "per_unit",
  },

  "twitch-livestream-views": {
    name: "Twitch Livestream Views",
    unitPriceUsd: 0.01,
    minQty: 100,
    maxQty: 10000,
    unitLabel: "views",
    platformLabel: "Twitch",
    returnPath: "/order/twitch-livestream-views",
    inputType: "twitch_stream",
    inputLabel: "Twitch livestream URL",
    inputPlaceholder: "https://twitch.tv/your_channel",
    pricingModel: "per_unit",
  },

  "twitch-clip-views": {
    name: "Twitch Clip Views",
    unitPriceUsd: 0.01,
    minQty: 100,
    maxQty: 10000,
    unitLabel: "views",
    platformLabel: "Twitch",
    returnPath: "/order/twitch-clip-views",
    inputType: "twitch_clip",
    inputLabel: "Twitch clip URL",
    inputPlaceholder: "https://clips.twitch.tv/yourclip",
    pricingModel: "per_unit",
  },

  // =========================
  // X (Twitter)
  // =========================

  "x-followers": {
    name: "X Followers",
    unitPriceUsd: 0.02,
    minQty: 100,
    maxQty: 100000,
    unitLabel: "followers",
    platformLabel: "X",
    returnPath: "/order/x-followers",
    inputType: "x_username",
    inputLabel: "X username",
    inputPlaceholder: "@yourusername",
    pricingModel: "per_unit",
  },

  "x-impressions": {
    name: "X Impressions",
    unitPriceUsd: 0.001,
    minQty: 1000,
    maxQty: 1000000,
    unitLabel: "impressions",
    platformLabel: "X",
    returnPath: "/order/x-impressions",
    inputType: "x_post",
    inputLabel: "Post URL",
    inputPlaceholder: "https://x.com/yourpost",
    pricingModel: "per_unit",
  },

  "x-likes": {
    name: "X Likes",
    unitPriceUsd: 0.01,
    minQty: 200,
    maxQty: 10000,
    unitLabel: "likes",
    platformLabel: "X",
    returnPath: "/order/x-likes",
    inputType: "x_post",
    inputLabel: "Post URL",
    inputPlaceholder: "https://x.com/yourpost",
    pricingModel: "per_unit",
  },

  // =========================
  // TikTok
  // =========================

  "tiktok-followers": {
    name: "TikTok Followers",
    unitPriceUsd: 0.02,
    minQty: 100,
    maxQty: 100000,
    unitLabel: "followers",
    platformLabel: "TikTok",
    returnPath: "/order/tiktok-followers",
    inputType: "tiktok_username",
    inputLabel: "TikTok username",
    inputPlaceholder: "@yourusername",
    pricingModel: "per_unit",
  },

  "tiktok-views": {
    name: "TikTok Views",
    unitPriceUsd: 0.002,
    minQty: 1000,
    maxQty: 100000,
    unitLabel: "views",
    platformLabel: "TikTok",
    returnPath: "/order/tiktok-views",
    inputType: "tiktok_video",
    inputLabel: "TikTok video link",
    inputPlaceholder: "https://tiktok.com/@username/video/...",
    pricingModel: "per_unit",
  },

  "tiktok-likes": {
    name: "TikTok Likes",
    unitPriceUsd: 0.003,
    minQty: 300,
    maxQty: 10000,
    unitLabel: "likes",
    platformLabel: "TikTok",
    returnPath: "/order/tiktok-likes",
    inputType: "tiktok_video",
    inputLabel: "TikTok video link",
    inputPlaceholder: "https://tiktok.com/@username/video/...",
    pricingModel: "per_unit",
  },

  // =========================
  // Snapchat
  // =========================

  "snapchat-followers": {
    name: "Snapchat Followers",
    unitPriceUsd: 0.03,
    minQty: 50,
    maxQty: 5000,
    unitLabel: "followers",
    platformLabel: "Snapchat",
    returnPath: "/order/snapchat-followers",
    inputType: "snapchat_username",
    inputLabel: "Snapchat username",
    inputPlaceholder: "your_username",
    pricingModel: "per_unit",
  },
}



app.get("/api/products/:slug", async (req, res) => {
  try {
    const slug = String(req.params.slug || "").trim()
    const product = PRODUCTS[slug]

    if (!product) {
      return res.status(404).json({ error: "Product not found" })
    }

    return res.json({
      slug,
      ...product,
    })
  } catch (err) {
    return res.status(500).json({
      error: "Server error",
      details: String(err),
    })
  }
})



app.get("/", (req, res) => {
  res.status(200).send("OK")
})



// Card payments disabled pending merchant approval. Existing webhooks remain
// available for historical payment reconciliation.
const CREDIT_PACKAGE_CATALOG = Object.freeze([
  { id: "wallet_silver_5", publicId: "silver", name: "Silver", usd: 5, credits: 500 },
  { id: "wallet_gold_10", publicId: "gold", name: "Gold", usd: 10, credits: 1000 },
  { id: "wallet_sponsor_100", publicId: "sponsor", name: "Sponsor", usd: 100, credits: 10000 },
])
const CREDIT_PACKAGE_ALIASES = Object.freeze({
  credits_500: "wallet_silver_5",
  wallet_silver: "wallet_silver_5",
  silver: "wallet_silver_5",
  credits_1000: "wallet_gold_10",
  wallet_gold: "wallet_gold_10",
  gold: "wallet_gold_10",
  credits_10000: "wallet_sponsor_100",
  wallet_sponsor: "wallet_sponsor_100",
  sponsor: "wallet_sponsor_100"
})
function findCreditPackage(id) {
  if (typeof id !== "string") return undefined
  const canonical = Object.hasOwn(CREDIT_PACKAGE_ALIASES, id) ? CREDIT_PACKAGE_ALIASES[id] : id
  return CREDIT_PACKAGE_CATALOG.find(p => p.id === canonical)
}
// Isolated sandbox checkout. Never writes to production wallets or orders.
const sandboxKey = process.env.STRIPE_TEST_SECRET_KEY || ""
const sandboxStripe = sandboxKey.startsWith("sk_test_") ? new Stripe(sandboxKey) : null
const sandboxEnabled = Boolean(sandboxStripe && process.env.STRIPE_TEST_WEBHOOK_SECRET && process.env.STRIPE_SANDBOX_ENABLED === "true")
const sandboxPrices = {
  wallet_silver_5: process.env.STRIPE_TEST_PRICE_5,
  wallet_gold_10: process.env.STRIPE_TEST_PRICE_10,
  wallet_sponsor_100: process.env.STRIPE_TEST_PRICE_100,
}
// Ephemeral test ledger: restart clears it. No production fulfillment.
const sandboxSessions = new Map()
app.post("/api/sandbox/checkout", async (req, res) => {
  if (!sandboxEnabled) return res.status(503).json({error: "Sandbox unavailable"})
  const user = await requireUser(req, res)
  if (!user) return
  const pkg = findCreditPackage(req.body?.packageId)
  if (!pkg || !sandboxPrices[pkg.id]) return res.status(400).json({error: "Package not configured"})
  try {
    const price = await sandboxStripe.prices.retrieve(sandboxPrices[pkg.id], {expand: ["product"]})
    if (price.livemode || !price.active || price.type !== "one_time" || price.currency !== "usd" || price.unit_amount !== pkg.usd * 100 || !price.product?.active || price.product.name !== `AutoBotsSales ${pkg.credits} Test Credits`) {
      return res.status(400).json({error: "Test price or product does not match the package"})
    }
    const session = await sandboxStripe.checkout.sessions.create({
      mode: "payment", line_items: [{price: price.id, quantity: 1}], payment_method_types: ["card"],
      success_url: `https://telehub.to`,
      cancel_url: `https://telehub.to`, metadata: {type: "sandbox_credit_test", user_id: user.id, package_id: pkg.id}
    })
    sandboxSessions.set(session.id, {userId: user.id, pkg, paid: false})
    return res.json({checkoutUrl: session.url})
  } catch (err) { console.error("Sandbox checkout failed", err.message); return res.status(400).json({error: "Unable to create test checkout; check test configuration"}) }
})
app.post("/api/sandbox/webhook", express.raw({type: "application/json"}), (req, res) => {
  if (!sandboxEnabled) return res.sendStatus(503)
  let event
  try { event = sandboxStripe.webhooks.constructEvent(req.body, req.headers["stripe-signature"], process.env.STRIPE_TEST_WEBHOOK_SECRET) }
  catch { return res.sendStatus(400) }
  if (event.livemode) return res.sendStatus(400)
  if (event.type !== "checkout.session.completed") return res.sendStatus(200)
  const session = event.data.object
  const row = sandboxSessions.get(session.id)
  if (!row) return res.sendStatus(404)
  if (session.livemode || session.payment_status !== "paid" || session.currency !== "usd" || session.amount_total !== row.pkg.usd * 100 || session.metadata?.type !== "sandbox_credit_test" || session.metadata?.user_id !== row.userId || session.metadata?.package_id !== row.pkg.id) return res.sendStatus(400)
  row.paid = true // idempotent, isolated from real wallets
  return res.sendStatus(200)
})
app.get("/api/sandbox/status", async (req, res) => {
  const user = await requireUser(req, res)
  if (!user) return
  const row = sandboxSessions.get(String(req.query.session || ""))
  if (!row || row.userId !== user.id) return res.sendStatus(404)
  return res.json({paid: row.paid, testCredits: row.paid ? row.pkg.credits : 0})
})
const livePrices = {wallet_silver_5: process.env.STRIPE_PRICE_5, wallet_gold_10: process.env.STRIPE_PRICE_10, wallet_sponsor_100: process.env.STRIPE_PRICE_100}
const liveTokenSecret = process.env.SHARED_LIVE_TOKEN_SECRET || ""
const liveEnabled = Boolean(stripe && process.env.STRIPE_LIVE_ENABLED === "true" && process.env.SHARED_SANDBOX_ENABLED !== "true" && process.env.STRIPE_SANDBOX_ENABLED !== "true" && process.env.STRIPE_WEBHOOK_SECRET?.startsWith("whsec_") && /^acct_[A-Za-z0-9]+$/.test(process.env.AUTOBOTS_STRIPE_ACCOUNT_ID || "") && liveTokenSecret.length >= 32 && liveTokenSecret !== process.env.SHARED_SANDBOX_TOKEN_SECRET && liveTokenSecret !== process.env.SHARED_BRIDGE_SECRET && Object.values(livePrices).every(v => /^price_[A-Za-z0-9]+$/.test(v || "")) && new Set(Object.values(livePrices)).size === 3)
const liveCheckoutPage = "https://telehub.to/checkout"
const liveReturnPage = "https://autobotssales.com/add-credits"
function liveTokenMac(payload, secret) {
  return crypto.createHmac("sha256", secret).update("autobots-live-checkout-v1." + payload).digest("hex")
}
function makeLiveToken(sessionId, secret, now = Date.now()) {
  const payload = Buffer.from(JSON.stringify({aud:"autobots-live-checkout", id:sessionId, exp:now+300000})).toString("base64url")
  return payload + "." + liveTokenMac(payload, secret)
}
function readLiveToken(token, secret, now = Date.now()) {
  if (typeof token !== "string" || token.length > 2048 || secret.length < 32) return null
  try {
    const parts = token.split(".")
    if (parts.length !== 2 || !/^[A-Za-z0-9_-]+$/.test(parts[0]) || !/^[a-f0-9]{64}$/.test(parts[1])) return null
    if (!crypto.timingSafeEqual(Buffer.from(parts[1], "hex"), Buffer.from(liveTokenMac(parts[0], secret), "hex"))) return null
    const v = JSON.parse(Buffer.from(parts[0], "base64url").toString("utf8"))
    return v.aud === "autobots-live-checkout" && /^cs_live_[A-Za-z0-9_]+$/.test(v.id) && Number.isSafeInteger(v.exp) && v.exp > now && v.exp <= now+300000 ? v.id : null
  } catch { return null }
}
function stripeHostedUrl(value) {
  try { const u = new URL(value); return u.origin === "https://checkout.stripe.com" && !u.username && !u.password ? u.href : null } catch { return null }
}
function livePriceMatches(price, pkg) {
  return Boolean(price && price.id === livePrices[pkg.id] && price.livemode === true && price.active === true && price.type === "one_time" && price.currency === "usd" && price.unit_amount === pkg.credits && price.product?.active === true && price.product.livemode === true && typeof price.product.id === "string" && typeof price.product.name === "string" && price.product.name.toLowerCase() === pkg.name.toLowerCase())
}
async function verifyLiveMerchant(requireCharges = false) {
  const account = await stripe.accounts.retrieve()
  if (account.id !== process.env.AUTOBOTS_STRIPE_ACCOUNT_ID || (requireCharges && account.charges_enabled !== true)) throw Error("Merchant account mismatch or unavailable")
  return account
}
async function loadLiveTopup(id) {
  const {data,error} = await supabase.from("credit_topups").select("*").eq("provider","stripe").eq("provider_payment_id",id).maybeSingle()
  if (error) throw error
  return data
}
function liveSessionMatches(s, row, pkg) {
  return Boolean(s && row && pkg && s.id === row.provider_payment_id && s.livemode === true && s.mode === "payment" && s.currency === "usd" && s.amount_total === pkg.credits && s.amount_subtotal === pkg.credits && s.client_reference_id === row.provider_order_id && s.metadata?.type === "rank_amount" && s.metadata?.order_id === row.provider_order_id && s.metadata?.user_id === row.user_id && s.metadata?.package_id === row.package_id && findCreditPackage(row.package_id) === pkg && Number(row.credits) === pkg.credits && Number(row.usd_amount) === pkg.usd && row.pay_currency === "usd" && row.provider === "stripe")
}
async function verifiedLiveOrder(id) {
  const row = await loadLiveTopup(id)
  if (!row) return null
  const pkg = findCreditPackage(row.package_id)
  const session = await stripe.checkout.sessions.retrieve(id)
  if (!liveSessionMatches(session,row,pkg)) return null
  const lines = await stripe.checkout.sessions.listLineItems(id,{limit:2})
  const line = lines.data[0]
  if (lines.has_more || lines.data.length !== 1 || line.quantity !== 1 || line.amount_total !== pkg.credits || line.amount_subtotal !== pkg.credits || line.currency !== "usd" || line.price?.id !== livePrices[pkg.id]) return null
  const price = await stripe.prices.retrieve(livePrices[pkg.id],{expand:["product"]})
  // Check current product identity, including the product attached to the purchased line.
  if (!livePriceMatches(price,pkg) || (typeof line.price.product === "string" ? line.price.product : line.price.product?.id) !== price.product.id) return null
  return {row,pkg,session}
}
app.get("/api/wallet/packages", (_req, res) => res.json({packages: CREDIT_PACKAGE_CATALOG.map(p => ({id: p.publicId, name: p.name, usd: p.usd})), cardPaymentsAvailable: liveEnabled, sandboxAvailable: sandboxEnabled}))
app.post("/api/stripe/create-guest-order-checkout", (_req,res) => res.status(503).json({error:"Sign in and purchase credits to pay by card."}))
app.post("/api/stripe/create-credit-checkout", async (req,res) => {
  res.set("Cache-Control","no-store")
  if (!liveEnabled) return res.status(503).json({error:"Card payments unavailable"})
  const user = await requireUser(req,res); if (!user) return
  const pkg = findCreditPackage(req.body?.packageId)
  if (!pkg) return res.status(400).json({error:"Invalid package"})
  let session;
  try {
    await verifyLiveMerchant(true)
    const price = await stripe.prices.retrieve(livePrices[pkg.id],{expand:["product"]})
    if (!livePriceMatches(price,pkg)) return res.status(503).json({error:"Credit product configuration mismatch"})
    const orderId = crypto.randomUUID()
    session = await stripe.checkout.sessions.create({mode:"payment",payment_method_types:["card"],line_items:[{price:price.id,quantity:1}],client_reference_id:orderId,success_url:"https://telehub.to",cancel_url:"https://telehub.to",metadata:{type:"rank_amount",user_id:user.id,package_id:pkg.id,order_id:orderId}},{idempotencyKey:orderId})
    const row = {user_id:user.id,provider:"stripe",provider_payment_id:session.id,provider_order_id:orderId,package_id:pkg.id,usd_amount:pkg.usd,credits:pkg.credits,pay_currency:"usd",price_amount:pkg.usd,status:"created"}
    if (!liveSessionMatches(session,row,pkg) || session.status !== "open" || !stripeHostedUrl(session.url)) throw Error("Invalid session")
    const {error} = await supabase.from("credit_topups").insert(row)
    if (error) throw error
    return res.json({checkoutUrl:liveCheckoutPage+"#mode=live&token="+encodeURIComponent(makeLiveToken(session.id,liveTokenSecret))})
  } catch(err) {
    if(session?.id) { try { await stripe.checkout.sessions.expire(session.id) } catch {} }
    console.error("AutoBotsSales checkout failed",err?.code || "request_failed")
    return res.status(502).json({error:"Unable to create payment"})
  }
})
app.post("/api/shared-live/summary",async(req,res)=>{
  res.set("Cache-Control","no-store"); res.set("Referrer-Policy","no-referrer"); res.vary("Origin")
  if(req.get("Origin") !== "https://telehub.to") return res.sendStatus(403)
  res.set("Access-Control-Allow-Origin","https://telehub.to")
  if(!liveEnabled) return res.sendStatus(503)
  const id = readLiveToken(req.body?.token,liveTokenSecret)
  if(!id) return res.status(403).json({error:"Invalid or expired checkout"})
  try {
    await verifyLiveMerchant(true)
    const order = await verifiedLiveOrder(id)
    if(!order || order.row.status !== "created" || order.session.status !== "open" || order.session.payment_status !== "unpaid") return res.sendStatus(410)
    const url = stripeHostedUrl(order.session.url)
    if(!url) return res.sendStatus(410)
    return res.json({merchant:"AutoBotsSales",sandbox:false,currency:"usd",cents:order.pkg.credits,credits:order.pkg.credits,checkoutUrl:url})
  } catch(err) { console.error("Shared live summary failed",err?.code || "request_failed"); return res.sendStatus(502) }
})
app.get("/api/stripe/status", async(req,res)=>{
  res.set("Cache-Control","no-store")
  const user=await requireUser(req,res); if(!user)return
  const id = typeof req.query.session === "string" ? req.query.session : ""
  if(!/^cs_live_[A-Za-z0-9_]+$/.test(id)) return res.sendStatus(400)
  try {
    const row = await loadLiveTopup(id)
    if(!row || row.user_id !== user.id) return res.sendStatus(404)
    if(row.status === "created" && stripe) {
      await verifyLiveMerchant()
      const s = await stripe.checkout.sessions.retrieve(id)
      if(s.status === "expired") return res.json({status:"expired",credits:0})
    }
    return res.json({status:row.status,credits:row.credits})
  } catch(err) { return res.sendStatus(502) }
})
app.post("/api/stripe/webhook",express.raw({type:"application/json"}),async(req,res)=>{
  // Do not gate fulfillment of previously issued sessions on the creation switch.
  if(!stripe || !process.env.STRIPE_WEBHOOK_SECRET)return res.sendStatus(503)
  let event
  try {event=stripe.webhooks.constructEvent(req.body,req.headers["stripe-signature"],process.env.STRIPE_WEBHOOK_SECRET)}catch{return res.sendStatus(400)}
  if(event.livemode !== true || (event.account && event.account !== process.env.AUTOBOTS_STRIPE_ACCOUNT_ID))return res.sendStatus(400)
  if(!["checkout.session.completed","checkout.session.expired","charge.refunded","charge.dispute.created","refund.updated"].includes(event.type))return res.sendStatus(200)
  try {
    await verifyLiveMerchant()
    if(["charge.refunded","charge.dispute.created","refund.updated"].includes(event.type)) {
      // Durable reconciliation queue; wallet reversal policy must be approved before automation.
      const object=event.data.object
      const {error}=await supabase.from("stripe_wallet_review_events").upsert({event_id:event.id,event_type:event.type,object_id:object.id,payment_intent_id:typeof object.payment_intent === "string" ? object.payment_intent : object.payment_intent?.id || null,charge_id:typeof object.charge === "string" ? object.charge : object.charge?.id || (event.type === "charge.refunded" ? object.id : null),amount_cents:object.amount_refunded ?? object.amount ?? null},{onConflict:"event_id",ignoreDuplicates:true})
      if(error)throw error
      return res.sendStatus(200)
    }
    const incoming=event.data.object
    if(incoming.metadata?.type!=="rank_amount")return res.sendStatus(200)
    if(!incoming.id?.startsWith("cs_live_"))return res.sendStatus(400)
    const order=await verifiedLiveOrder(incoming.id)
    if(!order)return res.sendStatus(409)
    const {session,row,pkg}=order
    if(event.type === "checkout.session.expired") {
      if(session.status !== "expired")return res.sendStatus(409)
      const {error}=await supabase.from("credit_topups").update({status:"expired"}).eq("provider","stripe").eq("provider_payment_id",session.id).eq("status","created")
      if(error)throw error
      return res.sendStatus(200)
    }
    if(session.status!=="complete" || session.payment_status!=="paid" || !session.payment_intent)return res.sendStatus(409)
    const intent=await stripe.paymentIntents.retrieve(session.payment_intent,{expand:["latest_charge"]})
    const charge=intent.latest_charge
    if(intent.livemode!==true || intent.status!=="succeeded" || intent.currency!=="usd" || intent.amount_received!==pkg.credits || !charge || typeof charge!=="object" || charge.paid!==true || charge.amount_refunded!==0 || charge.disputed===true)return res.sendStatus(409)
    // The existing database RPC must enforce atomic uniqueness and row locking.
    const {error}=await supabase.rpc("finalize_stripe_credit_topup",{p_session:session.id,p_order:row.provider_order_id,p_user:row.user_id,p_package:row.package_id,p_cents:session.amount_total})
    if(error)throw error
    return res.sendStatus(200)
  }catch(err){console.error("Stripe fulfillment failed",err?.code || "request_failed");return res.sendStatus(500)}
})

async function fetchNowPaymentsPaymentStatus(paymentId) {
  const r = await fetch(`https://api.nowpayments.io/v1/payment/${paymentId}`, {
    method: "GET",
    headers: {
      "x-api-key": process.env.NOWPAYMENTS_API_KEY,
    },
  })

  const data = await r.json()

  if (!r.ok) {
    throw new Error(
      `NOWPayments status lookup failed: ${JSON.stringify(data)}`
    )
  }

  return data
}

function normalizeNowPaymentsStatus(status) {
  return String(status || "").trim().toLowerCase()
}

function isFinishedStatus(status) {
  return normalizeNowPaymentsStatus(status) === "finished"
}

async function sendGuestOrderToMake(order) {
  const webhookUrl = process.env.MAKE_GUEST_WEBHOOK_URL
  if (!webhookUrl) {
    throw new Error("MAKE_GUEST_WEBHOOK_URL is not set")
  }

  const payload = {
    source:
      order.provider === "stripe"
        ? "guest_stripe_checkout"
        : "guest_crypto_checkout",
    email: order.email,
    productSlug: order.product_slug,
    productName: order.product_name,
    instagramUsername: order.instagram_username,
    quantity: order.quantity,
    usdAmount: order.usd_amount,
    providerOrderId: order.provider_order_id,
    providerPaymentId: order.provider_payment_id,
    paymentCurrency: order.pay_currency,
    paymentAmount: order.pay_amount,
    paidAt: order.paid_at || null,
  }

  const resp = await fetch(webhookUrl, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify(payload),
  })

  if (!resp.ok) {
    const text = await resp.text().catch(() => "")
    throw new Error(`Make webhook failed: ${resp.status} ${text}`)
  }

  return payload
}

async function sendDiscordOrderNotification({
  source,
  orderId,
  orderedAt,
  instagramUsername,
  productName,
  productSlug,
  quantity,
  email,
  userId,
}) {
  const webhookUrl = process.env.DISCORD_ORDER_WEBHOOK_URL

  if (!webhookUrl) {
    console.log("DISCORD_ORDER_WEBHOOK_URL not set, skipping Discord notification")
    return
  }

  const safeOrderedAt = orderedAt || new Date().toISOString()
  const safeUsername = instagramUsername || "N/A"
  const safeProductName = productName || productSlug || "Unknown Product"
  const safeQuantity = quantity ?? "N/A"

  const content = [
    "🛒 **New Order Received**",
    `**Source:** ${source || "unknown"}`,
    `**Order ID:** \`${orderId || "N/A"}\``,
    `**Ordered At:** ${safeOrderedAt}`,
    `**Username Submitted:** ${safeUsername}`,
    `**Product:** ${safeProductName}`,
    `**Quantity:** ${safeQuantity}`,
    email ? `**Email:** ${email}` : null,
    userId ? `**User ID:** \`${userId}\`` : null,
  ]
    .filter(Boolean)
    .join("\n")

  try {
    const resp = await fetch(webhookUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ content }),
    })

    if (!resp.ok) {
      const text = await resp.text().catch(() => "")
      console.error(`Discord webhook failed: ${resp.status} ${text}`)
      return
    }
  } catch (err) {
    console.error("Discord webhook request error:", err)
  }
}

/**
 * Fires Make webhook once and only once for a finished guest payment.
 * Safe against repeated NOWPayments IPNs and polling.
 */
async function maybeDispatchGuestMakeWebhook(supabase, paymentRow) {
  if (!paymentRow) return { sent: false, reason: "missing_row" }

  const status = normalizeNowPaymentsStatus(paymentRow.status)
  if (status !== "finished") {
    return { sent: false, reason: "status_not_finished" }
  }

  if (paymentRow.webhook_sent_at) {
    return { sent: false, reason: "already_sent" }
  }

  const { data: freshRow, error: freshErr } = await supabase
    .from("guest_order_payments")
    .select("*")
    .eq("id", paymentRow.id)
    .single()

  if (freshErr) {
    throw new Error(`Failed to re-read guest payment row: ${freshErr.message}`)
  }

  if (!freshRow) {
    return { sent: false, reason: "row_not_found_after_reread" }
  }

  if (normalizeNowPaymentsStatus(freshRow.status) !== "finished") {
    return { sent: false, reason: "fresh_status_not_finished" }
  }

  if (freshRow.webhook_sent_at) {
    return { sent: false, reason: "already_sent_after_reread" }
  }

  // Claim the row BEFORE sending to Make.
  // This prevents duplicate orders if IPN and polling hit at the same time.
  const sentAt = new Date().toISOString()

  const { data: claimedRows, error: claimErr } = await supabase
    .from("guest_order_payments")
    .update({
      webhook_sent_at: sentAt,
      webhook_last_error: null,
    })
    .eq("id", freshRow.id)
    .is("webhook_sent_at", null)
    .select("*")

  if (claimErr) {
    throw new Error(`Failed to claim webhook send: ${claimErr.message}`)
  }

  if (!claimedRows || claimedRows.length === 0) {
    return { sent: false, reason: "already_claimed" }
  }

  const claimedRow = claimedRows[0]

  try {
    await sendGuestOrderToMake(claimedRow)

    await sendProveSourceOrderPing({
      source:
        claimedRow.provider === "stripe"
          ? "guest_stripe_checkout"
          : "guest_crypto_checkout",
      orderId: claimedRow.provider_order_id,
      email: claimedRow.email,
      productSlug: claimedRow.product_slug,
      productName: claimedRow.product_name,
      targetValue: claimedRow.instagram_username,
      quantity: claimedRow.quantity,
      usdAmount: claimedRow.usd_amount,
      paymentMethod: claimedRow.provider,
    })
  } catch (err) {
    await supabase
      .from("guest_order_payments")
      .update({
        webhook_last_error: err.message || "Unknown webhook error",
      })
      .eq("id", claimedRow.id)

    throw err
  }

  return { sent: true, reason: "dispatched", sentAt }
}



async function sendProveSourceOrderPing(order) {
  const webhookUrl =
    process.env.PROVESOURCE_WEBHOOK_URL ||
    "https://hook.us2.make.com/sr9xmpaqrtggaqi7fnxss9bbrwh9kwxq"

  const payload = {
    source: order.source || "autobotssales_order",
    orderId: order.orderId || order.id || "",
    email: order.email || "",
    productSlug: order.productSlug || order.product_slug || "",
    productName: order.productName || order.product_name || "",
    targetValue:
      order.targetValue ||
      order.instagramUsername ||
      order.instagram_username ||
      "",
    quantity: order.quantity || 1,
    usdAmount: order.usdAmount || order.usd_amount || 0,
    paymentMethod: order.paymentMethod || "",
    createdAt: order.createdAt || new Date().toISOString(),
  }

  try {
    const resp = await fetch(webhookUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    })

    if (!resp.ok) {
      const text = await resp.text().catch(() => "")
      console.error("ProveSource ping failed:", resp.status, text)
    }
  } catch (err) {
    console.error("ProveSource ping error:", err)
  }
}



app.get("/api/orders/guest-payment-status", async (req, res) => {
  try {
    const orderId = String(req.query.orderId || "").trim()
    const email = String(req.query.email || "").trim().toLowerCase()

    console.log("guest-payment-status hit", { orderId, email })

    if (!orderId || !email) {
      return res.status(400).json({ error: "Missing orderId or email" })
    }

    const { data: localRow, error: localErr } = await supabase
      .from("guest_order_payments")
      .select("*")
      .eq("provider_order_id", orderId)
      .eq("email", email)
      .single()

    console.log("guest-payment-status localRow:", localRow)
    console.log("guest-payment-status localErr:", localErr)

    if (localErr || !localRow) {
      return res.status(404).json({ error: "Payment not found" })
    }
    
    if (localRow.provider === "stripe") {
      if (localRow.status === "finished") {
        try {
          await maybeDispatchGuestMakeWebhook(supabase, localRow)
        } catch (err) {
          console.error("stripe guest webhook dispatch failed", err)
        }
      }

      return res.json({
        orderId: localRow.provider_order_id,
        status: localRow.status,
        quantity: localRow.quantity,
        usdAmount: localRow.usd_amount,
        productName: localRow.product_name,
        instagramUsername: localRow.instagram_username,
        paidAt: localRow.paid_at,
      })
    }
    
    
    let finalRow = localRow
    const localStatus = String(localRow.status || "").toLowerCase()

    if (
      localRow.provider_payment_id &&
      localStatus !== "finished" &&
      localStatus !== "failed" &&
      localStatus !== "expired"
    ) {
      try {
        const remote = await fetchNowPaymentsPaymentStatus(
          localRow.provider_payment_id
        )

        console.log("guest-payment-status remote:", remote)

        const remoteStatus = String(remote.payment_status || "").toLowerCase()

        if (remoteStatus && remoteStatus !== localStatus) {
          const updatePayload = {
            status: remote.payment_status,
            paid_at:
              remoteStatus === "finished"
                ? (localRow.paid_at || new Date().toISOString())
                : localRow.paid_at,
            pay_amount: remote.pay_amount ?? localRow.pay_amount,
            pay_currency: remote.pay_currency ?? localRow.pay_currency,
            pay_address: remote.pay_address ?? localRow.pay_address,
          }

          const { data: updatedRow, error: updateErr } = await supabase
            .from("guest_order_payments")
            .update(updatePayload)
            .eq("id", localRow.id)
            .select("*")
            .single()

          console.log("guest-payment-status updateErr:", updateErr)
          console.log("guest-payment-status updatedRow:", updatedRow)

          if (!updateErr && updatedRow) {
            finalRow = updatedRow
          }
        }
      } catch (syncErr) {
        console.log("guest-payment-status syncErr:", syncErr)
      }
    }

    if (normalizeNowPaymentsStatus(finalRow.status) === "finished") {
      try {
        const webhookResult = await maybeDispatchGuestMakeWebhook(supabase, finalRow)
        console.log("guest-payment-status webhookResult:", webhookResult)
      } catch (err) {
        console.error("polling fallback webhook dispatch failed", err)
      }
    }

    return res.json({
      orderId: finalRow.provider_order_id,
      status: finalRow.status,
      quantity: finalRow.quantity,
      usdAmount: finalRow.usd_amount,
      payCurrency: finalRow.pay_currency,
      payAmount: finalRow.pay_amount,
      payAddress: finalRow.pay_address,
      productName: finalRow.product_name,
      instagramUsername: finalRow.instagram_username,
      paidAt: finalRow.paid_at,
    })
  } catch (err) {
    console.log("guest-payment-status exception:", err)
    return res.status(500).json({
      error: "Server error",
      details: String(err),
    })
  }
})

function verifyNowPaymentsIpn(rawBody, signature, ipnSecret) {
  const hmac = crypto
    .createHmac("sha512", ipnSecret)
    .update(rawBody)
    .digest("hex")
  return hmac === signature
}

app.post(
  "/api/nowpayments/guest-ipn",
  express.raw({ type: "*/*" }),
  async (req, res) => {
    try {
      const rawBody = req.body.toString("utf8")
      const signature = req.headers["x-nowpayments-sig"]

      if (
        !verifyNowPaymentsIpn(
          rawBody,
          String(signature || ""),
          process.env.NOWPAYMENTS_IPN_SECRET
        )
      ) {
        return res.status(401).send("invalid signature")
      }

      const body = JSON.parse(rawBody)

      const paymentStatus = normalizeNowPaymentsStatus(body.payment_status)
      const providerPaymentId = body.payment_id ?? body.id ?? null
      const providerOrderId = body.order_id ?? body.order_description ?? null

      if (!providerPaymentId && !providerOrderId) {
        console.error("guest-ipn missing identifiers", body)
        return res.status(400).json({
          ok: false,
          error: "Missing payment identifiers",
        })
      }

      let existingRow = null
      let findErr = null

      // 1) First try your own stable order id
      if (providerOrderId) {
        const byOrder = await supabase
          .from("guest_order_payments")
          .select("*")
          .eq("provider_order_id", String(providerOrderId))
          .single()

        if (!byOrder.error && byOrder.data) {
          existingRow = byOrder.data
        } else {
          findErr = byOrder.error
        }
      }

      // 2) Fallback to NOWPayments payment id
      if (!existingRow && providerPaymentId) {
        const byPayment = await supabase
          .from("guest_order_payments")
          .select("*")
          .eq("provider_payment_id", String(providerPaymentId))
          .single()

        if (!byPayment.error && byPayment.data) {
          existingRow = byPayment.data
        } else {
          findErr = byPayment.error
        }
      }

      if (!existingRow) {
        console.error("guest-ipn row lookup failed", {
          providerPaymentId,
          providerOrderId,
          error: findErr?.message || null,
        })
        return res.status(404).json({
          ok: false,
          error: "Guest payment row not found",
        })
      }

      const updatePayload = {
        status: paymentStatus,
      }

      if (providerPaymentId && !existingRow.provider_payment_id) {
        updatePayload.provider_payment_id = String(providerPaymentId)
      }

      if (providerOrderId && !existingRow.provider_order_id) {
        updatePayload.provider_order_id = String(providerOrderId)
      }

      if (body.pay_currency) {
        updatePayload.pay_currency = body.pay_currency
      }

      if (body.pay_amount != null) {
        updatePayload.pay_amount = body.pay_amount
      }

      if (body.pay_address) {
        updatePayload.pay_address = body.pay_address
      }

      if (isFinishedStatus(paymentStatus) && !existingRow.paid_at) {
        updatePayload.paid_at = new Date().toISOString()
      }

      const { data: updatedRows, error: updateErr } = await supabase
        .from("guest_order_payments")
        .update(updatePayload)
        .eq("id", existingRow.id)
        .select()

      if (updateErr) {
        console.error("guest-ipn update failed", updateErr)
        return res.status(500).json({
          ok: false,
          error: "Failed to update guest payment",
        })
      }

      const updatedRow = updatedRows?.[0] || {
        ...existingRow,
        ...updatePayload,
      }

      let webhookResult = { sent: false, reason: "not_attempted" }

      if (isFinishedStatus(updatedRow.status)) {
        try {
          webhookResult = await maybeDispatchGuestMakeWebhook(
            supabase,
            updatedRow
          )
        } catch (webhookErr) {
          console.error("guest Make webhook dispatch failed", webhookErr)

          await supabase
            .from("guest_order_payments")
            .update({
              webhook_last_error: webhookErr.message || "Unknown webhook error",
            })
            .eq("id", updatedRow.id)
        }
      }

      console.log("guest-ipn processed", {
        providerPaymentId,
        providerOrderId,
        paymentStatus,
        rowId: updatedRow.id,
        webhookResult,
      })

      return res.status(200).json({
        ok: true,
        paymentStatus,
        webhookResult,
      })
    } catch (err) {
      console.error("guest-ipn fatal error", err)
      return res.status(500).json({
        ok: false,
        error: "Internal server error",
      })
    }
  }
)



app.post("/api/orders/create-guest-payment", async (req, res) => {
  try {
    const {
      productSlug,
      productName,
      unitPriceUsd,
      quantity,
      email,
      targetValue,
      instagramUsername,
      returnPath,
      minQty,
      maxQty,
    } = req.body

    const cleanTargetValue = String(
      targetValue || instagramUsername || ""
    ).trim()
    const cleanQuantity = Number(quantity)
    const cleanEmail = String(email || "")
      .trim()
      .toLowerCase()
    const cleanUnitPriceUsd = Number(unitPriceUsd)
    const cleanReturnPath = String(returnPath || "").trim()

    if (!productSlug) {
      return res.status(400).json({ error: "Missing productSlug" })
    }

    if (!productName) {
      return res.status(400).json({ error: "Missing productName" })
    }

    if (!cleanTargetValue) {
      return res.status(400).json({ error: "Missing target value" })
    }

    if (!cleanEmail.includes("@")) {
      return res.status(400).json({ error: "Valid email required" })
    }

    if (!Number.isFinite(cleanQuantity) || cleanQuantity <= 0) {
      return res.status(400).json({ error: "Quantity must be positive" })
    }

    if (!Number.isFinite(cleanUnitPriceUsd) || cleanUnitPriceUsd <= 0) {
      return res.status(400).json({ error: "Invalid unit price" })
    }

    if (
      Number.isFinite(Number(minQty)) &&
      cleanQuantity < Number(minQty)
    ) {
      return res.status(400).json({
        error: `Quantity must be at least ${Number(minQty)}`,
      })
    }

    if (
      Number.isFinite(Number(maxQty)) &&
      cleanQuantity > Number(maxQty)
    ) {
      return res.status(400).json({
        error: `Quantity must be at most ${Number(maxQty)}`,
      })
    }

    if (!cleanReturnPath.startsWith("/")) {
      return res.status(400).json({ error: "Invalid returnPath" })
    }

    const usdAmount = Number(
      (cleanQuantity * cleanUnitPriceUsd).toFixed(2)
    )

    const providerOrderId = `guest_${Date.now()}_${Math.random()
      .toString(36)
      .slice(2, 10)}`

    const appBase = APP_BASE_URL
    const returnUrl =
      `${appBase}${cleanReturnPath}` +
      `?orderId=${encodeURIComponent(providerOrderId)}` +
      `&email=${encodeURIComponent(cleanEmail)}` +
      `&checkout=crypto`

    const payload = {
      price_amount: usdAmount,
      price_currency: "usd",
      order_id: providerOrderId,
      order_description: `${productName} for ${cleanTargetValue} (${cleanQuantity})`,
      ipn_callback_url: `${BACKEND_BASE_URL}/api/nowpayments/guest-ipn`,
      success_url: returnUrl,
      cancel_url: returnUrl,
    }

    const r = await fetch("https://api.nowpayments.io/v1/invoice", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-api-key": process.env.NOWPAYMENTS_API_KEY,
      },
      body: JSON.stringify(payload),
    })

    const data = await r.json()

    if (!r.ok) {
      console.error("NOWPayments create-guest-payment error:", data)
      return res.status(500).json({
        error: "Failed to create payment",
        details: data,
      })
    }

    if (!data.invoice_url) {
      return res.status(500).json({
        error: "NOWPayments did not return a hosted invoice URL",
        details: data,
      })
    }

    const insertPayload = {
      email: cleanEmail,
      product_slug: productSlug,
      product_name: productName,
      instagram_username: cleanTargetValue,
      quantity: cleanQuantity,
      unit_price_usd: cleanUnitPriceUsd,
      usd_amount: usdAmount,
      provider: "nowpayments",
      provider_payment_id: data.payment_id ? String(data.payment_id) : null,
      provider_order_id: providerOrderId,
      pay_currency: data.pay_currency || null,
      pay_amount: data.pay_amount || null,
      pay_address: data.pay_address || null,
      status: data.payment_status || "waiting",
      invoice_url: data.invoice_url,
      checkout_return_url: returnUrl,
    }

    const { error } = await supabase
      .from("guest_order_payments")
      .insert(insertPayload)

    if (error) {
      console.error("Supabase save guest payment error:", error)
      return res.status(500).json({
        error: "Failed to save guest payment",
        details: error.message,
      })
    }

    return res.json({
      success: true,
      orderId: providerOrderId,
      invoiceUrl: data.invoice_url,
      status: data.payment_status || "waiting",
      productName,
      quantity: cleanQuantity,
      usdAmount,
      unitPriceUsd: cleanUnitPriceUsd,
      returnUrl,
    })
  } catch (err) {
    console.error("create-guest-payment fatal error:", err)
    return res.status(500).json({
      error: "Server error",
      details: String(err),
    })
  }
})



app.post("/api/orders/create-guest-intent", async (req, res) => {
  try {
    const {
      productSlug,
      productName,
      unitPriceUsd,
      quantity,
      email,
      targetValue,
      instagramUsername,
      minQty,
      maxQty,
    } = req.body

    const cleanTargetValue = String(
      targetValue || instagramUsername || ""
    ).trim()
    const cleanQuantity = Number(quantity)
    const cleanEmail = String(email || "")
      .trim()
      .toLowerCase()
    const cleanUnitPriceUsd = Number(unitPriceUsd)

    if (!productSlug) {
      return res.status(400).json({ error: "Missing productSlug" })
    }

    if (!productName) {
      return res.status(400).json({ error: "Missing productName" })
    }

    if (!cleanTargetValue) {
      return res.status(400).json({ error: "Missing target value" })
    }

    if (!cleanEmail.includes("@")) {
      return res.status(400).json({ error: "Valid email required" })
    }

    if (!Number.isFinite(cleanQuantity) || cleanQuantity <= 0) {
      return res.status(400).json({ error: "Quantity must be positive" })
    }

    if (!Number.isFinite(cleanUnitPriceUsd) || cleanUnitPriceUsd <= 0) {
      return res.status(400).json({ error: "Invalid unit price" })
    }

    if (
      Number.isFinite(Number(minQty)) &&
      cleanQuantity < Number(minQty)
    ) {
      return res.status(400).json({
        error: `Quantity must be at least ${Number(minQty)}`,
      })
    }

    if (
      Number.isFinite(Number(maxQty)) &&
      cleanQuantity > Number(maxQty)
    ) {
      return res.status(400).json({
        error: `Quantity must be at most ${Number(maxQty)}`,
      })
    }

    const estimatedCredits = Math.round(cleanQuantity * cleanUnitPriceUsd * 100)

    const { error } = await supabase.from("guest_order_intents").insert({
      email: cleanEmail,
      product_slug: productSlug,
      instagram_username: cleanTargetValue,
      quantity: cleanQuantity,
      estimated_credits: estimatedCredits,
    })

    if (error) {
      return res.status(500).json({
        error: "Failed to save guest checkout details",
        details: error.message,
      })
    }

    return res.json({
      success: true,
      estimatedCredits,
    })
  } catch (err) {
    console.error("create-guest-intent error:", err)
    return res.status(500).json({
      error: "Server error",
      details: String(err),
    })
  }
})



const WALLET_CRYPTO_COINS = new Set(["ltc", "btc", "eth", "usdcsol", "usdttrc20", "doge"])
async function walletCryptoGet(path) {
  const r = await fetch("https://api.nowpayments.io/v1/" + path, {
    headers: { "x-api-key": process.env.NOWPAYMENTS_API_KEY }, signal: AbortSignal.timeout(12000)
  })
  if (!r.ok) throw new Error("NOWPayments lookup unavailable")
  return r.json()
}
app.post("/api/nowpayments/create-payment", async (req, res) => {
  try {
    const user = await requireUser(req,res)
    if (!user) return
    const userId = user.id
    if (req.body.userId && req.body.userId !== userId) return res.sendStatus(403)
    const {customUsdAmount: usdAmount, payCurrency = "ltc"} = req.body
    if (![5,10,100].includes(usdAmount) || !WALLET_CRYPTO_COINS.has(payCurrency))
      return res.status(400).json({error:"Choose a supported currency and deposit amount."})
    const credits = usdAmount * 100
    const packageKey = "custom"
    const orderId = `credit_${userId}_${crypto.randomUUID()}_${packageKey}`
    const enabled = await walletCryptoGet("merchant/coins")
    if (!Array.isArray(enabled.selectedCurrencies) || !enabled.selectedCurrencies.map(x=>String(x).toLowerCase()).includes(payCurrency))
      return res.status(400).json({error:"This cryptocurrency is not currently enabled."})
    const payout = process.env.NOWPAYMENTS_OUTCOME_CURRENCY
    if (payout) {
      const query = new URLSearchParams({currency_from:payCurrency,currency_to:payout,fiat_equivalent:"usd"})
      const minimum = await walletCryptoGet("min-amount?"+query)
      const minUsd = Number(minimum.fiat_equivalent)
      if (!Number.isFinite(minUsd) || minUsd <= 0) throw new Error("Minimum payment unavailable")
      if (usdAmount < minUsd) return res.status(400).json({error:`Minimum deposit for this currency is $${Math.ceil(minUsd*100)/100}. Choose a larger amount or another coin.`})
    }
    // The provider also enforces its current minimum when creating a payment.
    const r = await fetch("https://api.nowpayments.io/v1/payment", {
      method:"POST", headers:{"Content-Type":"application/json","x-api-key":process.env.NOWPAYMENTS_API_KEY},
      body:JSON.stringify({price_amount:usdAmount,price_currency:"usd",pay_currency:payCurrency,order_id:orderId,order_description:`AutoBotsSales wallet top-up $${usdAmount}`,ipn_callback_url:`${BACKEND_BASE_URL}/api/nowpayments/ipn`}), signal:AbortSignal.timeout(20000)
    })
    const data = await r.json()
    if (!r.ok) return res.status(400).json({error:"Unable to create crypto payment. The amount may be below the current minimum; try another coin or larger deposit."})
    if (!data.payment_id || !data.pay_address || !(Number(data.pay_amount)>0) || data.pay_currency!==payCurrency || Number(data.price_amount)!==usdAmount || data.price_currency!=="usd" || data.order_id!==orderId) throw new Error("Unexpected payment details")
    const {error} = await supabase.from("credit_topups").insert({user_id:userId,provider:"nowpayments",provider_payment_id:String(data.payment_id),provider_order_id:orderId,package_id:packageKey,usd_amount:usdAmount,credits,pay_currency:payCurrency,price_amount:data.pay_amount,status:"waiting"})
    if (error) throw error
    return res.json({payAddress:data.pay_address,payAmount:data.pay_amount,payCurrency, paymentId:data.payment_id,orderId,credits,usdAmount,payExtraId:data.payin_extra_id ?? null})
  } catch(err) { console.error("Crypto payment creation failed",err?.code || err?.message); return res.status(502).json({error:"Crypto payment unavailable. Please try again later."}) }
})

app.get("/api/nowpayments/payment-status", async (req, res) => {
  try {
    const authHeader = req.headers.authorization || ""
    const token = authHeader.startsWith("Bearer ")
      ? authHeader.slice(7)
      : null

    if (!token) {
      return res.status(401).json({ error: "Missing auth token" })
    }

    const {
      data: { user },
      error: authErr,
    } = await supabase.auth.getUser(token)

    if (authErr || !user) {
      return res.status(401).json({ error: "Invalid auth token" })
    }

    const orderId = String(req.query.orderId || "").trim()

    if (!orderId) {
      return res.status(400).json({ error: "Missing orderId" })
    }

    const { data, error } = await supabase
      .from("credit_topups")
      .select("provider_order_id, status, credits, usd_amount, pay_currency, price_amount, paid_at")
      .eq("user_id", user.id)
      .eq("provider_order_id", orderId)
      .single()

    if (error || !data) {
      return res.status(404).json({ error: "Payment not found" })
    }

    return res.json({
      orderId: data.provider_order_id,
      status: data.status,
      credits: data.credits,
      usdAmount: data.usd_amount,
      payCurrency: data.pay_currency,
      payAmount: data.price_amount,
      paidAt: data.paid_at,
    })
  } catch (err) {
    return res.status(500).json({
      error: "Server error",
      details: String(err),
    })
  }
})

app.post(
  "/api/nowpayments/ipn",
  express.raw({ type: "*/*" }),
  async (req, res) => {
    try {
      const rawBody = req.body.toString("utf8")
      const signature = req.headers["x-nowpayments-sig"]

      if (
        !verifyNowPaymentsIpn(
          rawBody,
          String(signature || ""),
          process.env.NOWPAYMENTS_IPN_SECRET
        )
      ) {
        return res.status(401).send("invalid signature")
      }

      const payload = JSON.parse(rawBody)
      const { payment_id, order_id } = payload
      if (!payment_id || !order_id) return res.sendStatus(400)
      const {data: existing,error: findErr} = await supabase.from("credit_topups").select("*").eq("provider","nowpayments").eq("provider_order_id",order_id).single()
      if (findErr || !existing) return res.sendStatus(404)
      if (String(payment_id)!==String(existing.provider_payment_id)) return res.sendStatus(409)
      if (existing.status==="finished") return res.sendStatus(200)
      // Re-fetch the payment using merchant credentials; never trust a browser or IPN amount alone.
      const p = await fetchNowPaymentsPaymentStatus(encodeURIComponent(String(payment_id)))
      if (String(p.payment_id)!==String(existing.provider_payment_id) || p.order_id!==order_id || p.pay_currency!==existing.pay_currency || p.price_currency!=="usd" || Number(p.price_amount)!==Number(existing.usd_amount)) return res.sendStatus(409)
      const status = normalizeNowPaymentsStatus(p.payment_status)
      if (status!=="finished") {
        const {error}=await supabase.from("credit_topups").update({status}).eq("id",existing.id).eq("provider","nowpayments").neq("status","finished")
        if(error) throw error
        return res.sendStatus(200)
      }
      // Compare received crypto to the original quoted amount. Underpayments require review.
      if (!(Number(existing.price_amount)>0) || !Number.isFinite(Number(p.actually_paid)) || Number(p.actually_paid)<Number(existing.price_amount)) {
        console.warn("Crypto underpayment requires review",order_id)
        return res.sendStatus(409)
      }
      const {error}=await supabase.rpc("finalize_nowpayments_wallet_topup",{p_order:order_id,p_payment:String(payment_id),p_coin:p.pay_currency,p_usd:Number(p.price_amount),p_received:Number(p.actually_paid)})
      if(error) throw error
      return res.sendStatus(200)
    } catch (err) {
      return res.status(500).send(String(err))
    }
  }
)

function extractSafeDeliveryMessage(makeData) {
  const rawMessage =
    makeData?.deliveryMessage ||
    makeData?.message ||
    makeData?.botInvite ||
    makeData?.botinvite ||
    makeData?.bot_invite ||
    makeData?.deliveryValue ||
    ""

  const message = String(rawMessage || "").trim()

  if (!message) return ""

  return message
}

app.post("/api/orders/create", async (req, res) => {
  try {
    const authHeader = req.headers.authorization || ""
    const token = authHeader.startsWith("Bearer ")
      ? authHeader.slice(7)
      : null

    if (!token) {
      return res.status(401).json({ error: "Missing auth token" })
    }

    const {
      data: { user },
      error: authErr,
    } = await supabase.auth.getUser(token)

    if (authErr || !user) {
      return res.status(401).json({ error: "Invalid auth token" })
    }

    const {
      productSlug,
      productName,
      unitPriceUsd,
      quantity,
      targetValue,
      instagramUsername,
      minQty,
      maxQty,
    } = req.body

    const cleanTargetValue = String(
      targetValue || instagramUsername || ""
    ).trim()
    const cleanQuantity = Number(quantity)
    const cleanUnitPriceUsd = Number(unitPriceUsd)

    if (!productSlug) {
      return res.status(400).json({ error: "Missing productSlug" })
    }

    if (!productName) {
      return res.status(400).json({ error: "Missing productName" })
    }

    if (!cleanTargetValue) {
      return res.status(400).json({ error: "Missing target value" })
    }

    if (!Number.isFinite(cleanQuantity) || cleanQuantity <= 0) {
      return res.status(400).json({ error: "Quantity must be positive" })
    }

    if (!Number.isFinite(cleanUnitPriceUsd) || cleanUnitPriceUsd <= 0) {
      return res.status(400).json({ error: "Invalid unit price" })
    }

    if (Number.isFinite(Number(minQty)) && cleanQuantity < Number(minQty)) {
      return res.status(400).json({
        error: `Quantity must be at least ${Number(minQty)}`,
      })
    }

    if (Number.isFinite(Number(maxQty)) && cleanQuantity > Number(maxQty)) {
      return res.status(400).json({
        error: `Quantity must be at most ${Number(maxQty)}`,
      })
    }

    const creditCost = Math.round(cleanQuantity * cleanUnitPriceUsd * 100)
    const usdAmount = Number((creditCost / 100).toFixed(2))

    const { data: wallet, error: walletErr } = await supabase
      .from("wallets")
      .select("credit_balance")
      .eq("user_id", user.id)
      .single()

    if (walletErr || !wallet) {
      return res.status(500).json({ error: "Wallet not found" })
    }

    if (wallet.credit_balance < creditCost) {
      return res.status(400).json({
        error: "Not enough credits",
        currentBalance: wallet.credit_balance,
        requiredCredits: creditCost,
      })
    }

    const newBalance = wallet.credit_balance - creditCost

    const { data: order, error: orderErr } = await supabase
      .from("orders")
      .insert({
        user_id: user.id,
        product_name: productName,
        quantity: cleanQuantity,
        instagram_username: cleanTargetValue,
        amount: creditCost,
        status: "pending",
      })
      .select()
      .single()

    if (orderErr || !order) {
      return res.status(500).json({
        error: "Failed to create order",
        details: orderErr?.message || "Unknown order error",
      })
    }

    const { error: updateWalletErr } = await supabase
      .from("wallets")
      .update({ credit_balance: newBalance })
      .eq("user_id", user.id)

    if (updateWalletErr) {
      return res.status(500).json({
        error: "Failed to deduct credits",
        details: updateWalletErr.message,
      })
    }

    const { error: txErr } = await supabase
      .from("credit_transactions")
      .insert({
        user_id: user.id,
        amount: -creditCost,
        type: "purchase",
      })

    if (txErr) {
      return res.status(500).json({
        error: "Failed to log transaction",
        details: txErr.message,
      })
    }

    const makeRes = await fetch(process.env.MAKE_WEBHOOK_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        orderId: order.id,
        userId: user.id,
        productSlug,
        productName,
        usdAmount,
        targetValue: cleanTargetValue,
        instagramUsername: cleanTargetValue,
        quantity: cleanQuantity,
        paymentMethod: "credits",
      }),
    })

    let makeData = {}

    try {
      makeData = await makeRes.json()
    } catch {
      makeData = {}
    }

    if (!makeRes.ok) {
      return res.status(500).json({
        error: "Order created, but fulfillment failed",
      })
    }

    const { error: updateOrderStatusErr } = await supabase
      .from("orders")
      .update({ status: "completed" })
      .eq("id", order.id)

    if (updateOrderStatusErr) {
      return res.status(500).json({
        error: "Failed to update order status",
        details: updateOrderStatusErr.message,
      })
    }

    let deliveryMessage = extractSafeDeliveryMessage(makeData)

    const codeProducts = [
      "discord-promo",
      "discord-one-time-code",
      "nitro-code",
    ]

    if (!deliveryMessage && codeProducts.includes(productSlug)) {
      const codeReservation = await reserveNextProductCode({
        productSlug,
        userId: user.id,
        orderId: order.id,
      })

      if (!codeReservation.ok) {
        return res.status(500).json({
          error: codeReservation.error || "No delivery code available",
        })
      }

      deliveryMessage = `Your code: ${codeReservation.code}`
    }

    await sendProveSourceOrderPing({
      source: "credits_checkout",
      orderId: order.id,
      userId: user.id,
      productSlug,
      productName,
      email: user.email || "",
      targetValue: cleanTargetValue,
      quantity: cleanQuantity,
      usdAmount,
      creditCost,
      paymentMethod: "credits",
    })
    
    return res.json({
      success: true,
      orderId: order.id,
      productName,
      quantity: cleanQuantity,
      usdAmount,
      creditCost,
      status: "completed",
      newBalance,
      deliveryMessage,
    })
  } catch (err) {
    console.error("create order fatal error:", err)
    return res.status(500).json({
      error: "Server error",
      details: String(err),
    })
  }
})

app.get("/api/orders/my-orders", async (req, res) => {
  try {
    const authHeader = req.headers.authorization || ""
    const token = authHeader.startsWith("Bearer ")
      ? authHeader.slice(7)
      : null

    if (!token) {
      return res.status(401).json({ error: "Missing auth token" })
    }

    const {
      data: { user },
      error: authErr,
    } = await supabase.auth.getUser(token)

    if (authErr || !user) {
      return res.status(401).json({ error: "Invalid auth token" })
    }

    const { data: orders, error } = await supabase
      .from("orders")
      .select("id, product_name, quantity, instagram_username, amount, status, created_at")
      .eq("user_id", user.id)
      .order("created_at", { ascending: false })

    if (error) {
      return res.status(500).json({ error: "Failed to load orders" })
    }

    return res.json(orders)
  } catch (err) {
    return res.status(500).json({
      error: "Server error",
      details: String(err),
    })
  }
})

const PORT = process.env.PORT || 3000



app.get("/api/history/my-history", async (req, res) => {
  try {
    const authHeader = req.headers.authorization || ""
    const token = authHeader.startsWith("Bearer ")
      ? authHeader.slice(7)
      : null

    if (!token) {
      return res.status(401).json({ error: "Missing auth token" })
    }

    const {
      data: { user },
      error: authErr,
    } = await supabase.auth.getUser(token)

    if (authErr || !user) {
      return res.status(401).json({ error: "Invalid auth token" })
    }

    const { data: orders, error: ordersErr } = await supabase
      .from("orders")
      .select("id, product_name, quantity, instagram_username, amount, status, created_at")
      .eq("user_id", user.id)
      .order("created_at", { ascending: false })

    if (ordersErr) {
      return res.status(500).json({
        error: "Failed to load orders",
        details: ordersErr.message,
      })
    }

    const { data: taskRewards, error: taskErr } = await supabase
      .from("task_submissions")
      .select("id, task_title, reward_credits, status, created_at")
      .eq("user_id", user.id)
      .eq("status", "approved")
      .order("created_at", { ascending: false })

    if (taskErr) {
      return res.status(500).json({
        error: "Failed to load task rewards",
        details: taskErr.message,
      })
    }

    const normalizedOrders = (orders || []).map((order) => {
      const title = String(order.product_name || "Order")
      const isCreditTopup =
        title.toLowerCase().includes("credits top-up")

      return {
        id: `order-${order.id}`,
        entry_type: isCreditTopup ? "ramk_amount" : "order",
        title: isCreditTopup ? "Credit Top-up" : title,
        username: order.instagram_username || "",
        quantity: order.quantity ?? null,
        credits: isCreditTopup
          ? Math.abs(Number(order.amount || 0))
          : -Math.abs(Number(order.amount || 0)),
        status: order.status || "completed",
        created_at: order.created_at,
      }
    })

    const normalizedTaskRewards = (taskRewards || []).map((task) => ({
      id: `task-${task.id}`,
      entry_type: "task_reward",
      title: task.task_title || "Task Reward",
      username: "",
      quantity: null,
      credits: Math.abs(Number(task.reward_credits || 0)),
      status: task.status || "approved",
      created_at: task.created_at,
    }))

    const merged = [...normalizedOrders, ...normalizedTaskRewards].sort(
      (a, b) =>
        new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
    )

    return res.json(merged)
  } catch (err) {
    console.error("my-history fatal error:", err)
    return res.status(500).json({
      error: "Server error",
      details: String(err),
    })
  }
})





function hashApiKey(apiKey) {
  return crypto.createHash("sha256").update(apiKey).digest("hex")
}

function generateApiKey() {
  return `fol_${crypto.randomBytes(32).toString("hex")}`
}

async function requireApiKey(req, res) {
  const apiKey = String(req.headers["x-api-key"] || "").trim()

  if (!apiKey) {
    res.status(401).json({ error: "Missing x-api-key header" })
    return null
  }

  const keyHash = hashApiKey(apiKey)

  const { data: keyRow, error } = await supabase
    .from("api_keys")
    .select("*")
    .eq("key_hash", keyHash)
    .eq("is_active", true)
    .single()

  if (error || !keyRow) {
    res.status(401).json({ error: "Invalid API key" })
    return null
  }

  await supabase
    .from("api_keys")
    .update({ last_used_at: new Date().toISOString() })
    .eq("id", keyRow.id)

  return keyRow
}

app.post("/api/developer/api-keys/create", async (req, res) => {
  try {
    const user = await requireUser(req, res)
    if (!user) return

    const name = String(req.body.name || "Default API Key").trim()

    const apiKey = generateApiKey()
    const keyHash = hashApiKey(apiKey)
    const keyPrefix = apiKey.slice(0, 12)

    const { data, error } = await supabase
      .from("api_keys")
      .insert({
        user_id: user.id,
        name,
        key_hash: keyHash,
        key_prefix: keyPrefix,
      })
      .select("id, name, key_prefix, is_active, created_at, last_used_at")
      .single()

    if (error) {
      return res.status(500).json({
        error: "Failed to create API key",
        details: error.message,
      })
    }

    return res.json({
      success: true,
      apiKey,
      key: data,
      warning: "Copy this key now. You will not be able to see it again.",
    })
  } catch (err) {
    return res.status(500).json({
      error: "Server error",
      details: String(err),
    })
  }
})

app.get("/api/developer/api-keys", async (req, res) => {
  try {
    const user = await requireUser(req, res)
    if (!user) return

    const { data, error } = await supabase
      .from("api_keys")
      .select("id, name, key_prefix, is_active, created_at, last_used_at")
      .eq("user_id", user.id)
      .order("created_at", { ascending: false })

    if (error) {
      return res.status(500).json({
        error: "Failed to load API keys",
        details: error.message,
      })
    }

    return res.json(data || [])
  } catch (err) {
    return res.status(500).json({
      error: "Server error",
      details: String(err),
    })
  }
})

app.post("/api/developer/api-keys/:id/revoke", async (req, res) => {
  try {
    const user = await requireUser(req, res)
    if (!user) return

    const id = String(req.params.id || "").trim()

    const { error } = await supabase
      .from("api_keys")
      .update({ is_active: false })
      .eq("id", id)
      .eq("user_id", user.id)

    if (error) {
      return res.status(500).json({
        error: "Failed to revoke API key",
        details: error.message,
      })
    }

    return res.json({ success: true })
  } catch (err) {
    return res.status(500).json({
      error: "Server error",
      details: String(err),
    })
  }
})

app.get("/api/v1/products", async (req, res) => {
  const keyRow = await requireApiKey(req, res)
  if (!keyRow) return

  const products = Object.entries(PRODUCTS).map(([slug, product]) => ({
    slug,
    name: product.name,
    unitPriceUsd: product.unitPriceUsd,
    minQty: product.minQty,
    maxQty: product.maxQty,
    unitLabel: product.unitLabel,
    platformLabel: product.platformLabel,
    inputType: product.inputType,
    inputLabel: product.inputLabel,
  }))

  return res.json({
    success: true,
    products,
  })
})

app.get("/api/v1/balance", async (req, res) => {
  const keyRow = await requireApiKey(req, res)
  if (!keyRow) return

  const { data: wallet, error } = await supabase
    .from("wallets")
    .select("credit_balance")
    .eq("user_id", keyRow.user_id)
    .single()

  if (error || !wallet) {
    return res.status(404).json({ error: "Wallet not found" })
  }

  return res.json({
    success: true,
    creditBalance: Number(wallet.credit_balance || 0),
    usdBalance: Number(wallet.credit_balance || 0) / 100,
  })
})

app.post("/api/v1/orders", async (req, res) => {
  try {
    const keyRow = await requireApiKey(req, res)
    if (!keyRow) return

    const productSlug = String(req.body.product_slug || req.body.productSlug || "").trim()
    const quantity = Number(req.body.quantity)
    const target = String(req.body.target || req.body.targetValue || "").trim()

    const product = PRODUCTS[productSlug]

    if (!product) {
      return res.status(400).json({ error: "Invalid product_slug" })
    }

    if (!target) {
      return res.status(400).json({ error: "Missing target" })
    }

    if (!Number.isFinite(quantity) || quantity <= 0) {
      return res.status(400).json({ error: "Invalid quantity" })
    }

    if (quantity < product.minQty) {
      return res.status(400).json({
        error: `Quantity must be at least ${product.minQty}`,
      })
    }

    if (quantity > product.maxQty) {
      return res.status(400).json({
        error: `Quantity must be at most ${product.maxQty}`,
      })
    }

    const creditCost = Math.round(quantity * product.unitPriceUsd * 100)
    const usdAmount = Number((creditCost / 100).toFixed(2))

    const { data: wallet, error: walletErr } = await supabase
      .from("wallets")
      .select("credit_balance")
      .eq("user_id", keyRow.user_id)
      .single()

    if (walletErr || !wallet) {
      return res.status(500).json({ error: "Wallet not found" })
    }

    if (Number(wallet.credit_balance || 0) < creditCost) {
      return res.status(400).json({
        error: "Not enough credits",
        currentBalance: Number(wallet.credit_balance || 0),
        requiredCredits: creditCost,
      })
    }

    const newBalance = Number(wallet.credit_balance || 0) - creditCost

    const { data: order, error: orderErr } = await supabase
      .from("orders")
      .insert({
        user_id: keyRow.user_id,
        product_name: product.name,
        quantity,
        instagram_username: target,
        amount: creditCost,
        status: "pending",
      })
      .select()
      .single()

    if (orderErr || !order) {
      return res.status(500).json({
        error: "Failed to create order",
        details: orderErr?.message || "Unknown error",
      })
    }

    const { error: updateWalletErr } = await supabase
      .from("wallets")
      .update({ credit_balance: newBalance })
      .eq("user_id", keyRow.user_id)

    if (updateWalletErr) {
      return res.status(500).json({
        error: "Failed to deduct credits",
        details: updateWalletErr.message,
      })
    }

    await supabase.from("credit_transactions").insert({
      user_id: keyRow.user_id,
      amount: -creditCost,
      type: "api_purchase",
    })

    let apiUserEmail = ""
    try {
      const {
        data: { user },
      } = await supabase.auth.admin.getUserById(keyRow.user_id)

      apiUserEmail = user?.email || ""
    } catch {
      apiUserEmail = ""
    }

    const fulfillmentPayload = {
      productSlug,
      productName: product.name,
      email: apiUserEmail,
      quantity,
      targetValue: target,
      instagramUsername: target,
      orderId: order.id,
      status: "finished",
      paymentMethod: "api",
      creditCost,
      usdAmount,
      userId: keyRow.user_id,
      source: "api",
    }

    const makeRes = await fetch(process.env.MAKE_WEBHOOK_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify(fulfillmentPayload),
    })

    let makeData = null
    try {
      makeData = await makeRes.json()
    } catch {
      makeData = null
    }

    if (!makeRes.ok) {
      return res.status(500).json({
        error: "Order created, but fulfillment webhook failed",
        orderId: order.id,
      })
    }

    await sendDiscordOrderNotification({
      source: "api",
      orderId: order.id,
      orderedAt: new Date().toISOString(),
      instagramUsername: target,
      productName: product.name,
      productSlug,
      quantity,
      email: apiUserEmail,
      userId: keyRow.user_id,
    })

    await supabase
      .from("orders")
      .update({ status: "completed" })
      .eq("id", order.id)

    return res.json({
      success: true,
      order_id: order.id,
      product_slug: productSlug,
      product_name: product.name,
      target,
      quantity,
      credit_cost: creditCost,
      usd_amount: usdAmount,
      status: "completed",
      new_balance: newBalance,
      fulfillment: makeData,
    })
  } catch (err) {
    console.error("api order fatal error:", err)
    return res.status(500).json({
      error: "Server error",
      details: String(err),
    })
  }
})


app.listen(PORT, () => {
  console.log(`Server listening on ${PORT}`)
})
