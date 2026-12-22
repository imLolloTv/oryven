import { createLogger } from "@oryven/config";
import {
  createDatabase,
  instanceEmailSettings,
  runMigrations,
  users,
  withSystemBypassRls,
} from "@oryven/database";
import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../app.ts";
import { ensureInstanceBootstrapState } from "../modules/auth/bootstrap.ts";
import type { OidcProviderClient } from "../modules/auth/oidc.ts";
import { createAuthActionToken } from "../modules/email/service.ts";

const OWNER_DATABASE_URL =
  process.env.DATABASE_MIGRATE_URL ??
  process.env.DATABASE_URL ??
  "postgres://oryven:oryven@127.0.0.1:5432/oryven";
const APP_ROLE_PASSWORD = process.env.POSTGRES_APP_PASSWORD ?? "oryven_app_dev";

function buildAppRoleUrl(ownerUrl: string, appUser: string, appPassword: string): string {
  const parsed = new URL(ownerUrl);
  parsed.username = appUser;
  parsed.password = appPassword;
  return parsed.toString();
}

function extractSessionCookie(res: Response): string {
  const header = res.headers.get("set-cookie") ?? "";
  const match = header.match(/oryven_session=([^;]+)/);
  if (!match?.[1]) {
    throw new Error(`Missing oryven_session cookie in response: ${header}`);
  }
  return `oryven_session=${match[1]}`;
}

const unconfiguredOidcProvider: OidcProviderClient = {
  isConfigured: false,
  createAuthorizationRequest: async () => {
    throw new Error("OIDC is intentionally disabled in this test");
  },
  exchangeCode: async () => {
    throw new Error("OIDC is intentionally disabled in this test");
  },
};

describe("Local Password Authentication & Bootstrap (no OIDC required)", () => {
  const ownerConn = createDatabase(OWNER_DATABASE_URL, { maxConnections: 2 });
  const appConn = createDatabase(
    buildAppRoleUrl(OWNER_DATABASE_URL, "oryven_app", APP_ROLE_PASSWORD),
    { maxConnections: 4 },
  );

  let app: ReturnType<typeof createApp>;
  let setupToken = "";

  beforeAll(async () => {
    await runMigrations(OWNER_DATABASE_URL, {
      appRoleName: "oryven_app",
      appRolePassword: APP_ROLE_PASSWORD,
    });

    await ownerConn.db.transaction(async (tx) => {
      await tx.execute(sql`SELECT set_config('app.bypass_rls', 'on', true)`);
      await tx.execute(sql`DELETE FROM registration_invites`);
      await tx.execute(sql`DELETE FROM user_sessions`);
      await tx.execute(sql`DELETE FROM user_identities`);
      await tx.execute(sql`DELETE FROM users`);
      await tx.execute(
        sql`UPDATE instance_state SET status = 'UNINITIALIZED', setup_token_hash = NULL, initialized_at = NULL, initialized_by_user_id = NULL, registration_mode = 'invite_only' WHERE id = 1`,
      );
    });

    setupToken = "local-bootstrap-setup-token-1234567890";
    await ensureInstanceBootstrapState({
      db: ownerConn.db,
      dataDir: "./storage-test-local-auth",
      configuredSetupToken: setupToken,
      logger: createLogger({ service: "oryven-test", level: "error" }),
    });

    app = createApp({
      version: "1.0.0-rc.1",
      appUrl: "http://localhost:8080",
      corsOrigin: "http://localhost:8080",
      publicRegistrationEnabled: false,
      telemetryEnabled: false,
      rateLimitMax: 500,
      authRateLimitMax: 100,
      rateLimitWindowMs: 60_000,
      logger: createLogger({ service: "oryven-test", level: "error" }),
      checkDatabase: async () => ({ ok: true, latencyMs: 1 }),
      db: appConn.db,
      oidcProvider: unconfiguredOidcProvider,
    });
  });

  afterAll(async () => {
    await ownerConn.db.transaction(async (tx) => {
      await tx.execute(sql`SELECT set_config('app.bypass_rls', 'on', true)`);
      await tx.execute(sql`DELETE FROM registration_invites`);
      await tx.execute(sql`DELETE FROM user_sessions`);
      await tx.execute(sql`DELETE FROM users`);
      await tx.execute(
        sql`UPDATE instance_state SET status = 'UNINITIALIZED', setup_token_hash = NULL, initialized_at = NULL, initialized_by_user_id = NULL, registration_mode = 'invite_only' WHERE id = 1`,
      );
    });
    await appConn.close();
    await ownerConn.close();
  });

  it("bootstraps local ADMIN without OIDC, logs in via username/email, and enforces invite_only & approval_required", async () => {
    // 1. Bad setup token rejected
    const badSetup = await app.request("/api/v1/bootstrap/local", {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: "http://localhost:8080" },
      body: JSON.stringify({
        setupToken: "wrong-setup-token-1234567890",
        username: "localboss",
        password: "StrongPassword123!",
      }),
    });
    expect(badSetup.status).toBe(403);

    // 2. Valid local bootstrap creates ADMIN and signs in even with OIDC disabled
    const goodSetup = await app.request("/api/v1/bootstrap/local", {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: "http://localhost:8080" },
      body: JSON.stringify({
        setupToken,
        username: "localboss",
        password: "StrongPassword123!",
        displayName: "Local Boss",
        email: "boss@local.test",
      }),
    });
    expect(goodSetup.status).toBe(201);
    const adminCookie = extractSessionCookie(goodSetup);
    const setupBody = (await goodSetup.json()) as {
      user: { username: string; role: string };
      pendingApproval: boolean;
    };
    expect(setupBody.user.username).toBe("localboss");
    expect(setupBody.user.role).toBe("OWNER");
    expect(setupBody.pendingApproval).toBe(false);

    // 3. Repeat bootstrap blocked (409)
    const repeatSetup = await app.request("/api/v1/bootstrap/local", {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: "http://localhost:8080" },
      body: JSON.stringify({
        setupToken,
        username: "anotherboss",
        password: "StrongPassword123!",
      }),
    });
    expect(repeatSetup.status).toBe(409);

    // 4. Providers endpoint advertises localAuthEnabled=true, oidcEnabled=false
    const providersRes = await app.request("/api/v1/auth/providers");
    expect(providersRes.status).toBe(200);
    const providers = (await providersRes.json()) as {
      oidcEnabled: boolean;
      localAuthEnabled: boolean;
    };
    expect(providers.oidcEnabled).toBe(false);
    expect(providers.localAuthEnabled).toBe(true);

    // 5. Wrong password rejected (401)
    const badLogin = await app.request("/api/v1/auth/login/local", {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: "http://localhost:8080" },
      body: JSON.stringify({ identifier: "localboss", password: "WrongPassword!" }),
    });
    expect(badLogin.status).toBe(401);

    // 6. Login by email succeeds and returns working session cookie
    const emailLogin = await app.request("/api/v1/auth/login/local", {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: "http://localhost:8080" },
      body: JSON.stringify({ identifier: "boss@local.test", password: "StrongPassword123!" }),
    });
    expect(emailLogin.status).toBe(200);
    const sessionCookie = extractSessionCookie(emailLogin);
    const meRes = await app.request("/api/v1/auth/me", {
      headers: { Cookie: sessionCookie },
    });
    expect(meRes.status).toBe(200);

    // 7. Invite-only registration blocks missing invite (403)
    const blockedReg = await app.request("/api/v1/auth/register", {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: "http://localhost:8080" },
      body: JSON.stringify({
        username: "invited_user",
        password: "UserPassword123!",
      }),
    });
    expect(blockedReg.status).toBe(403);

    // 8. Admin creates single-use invite; registration succeeds once, fails on reuse
    const inviteRes = await app.request("/api/v1/admin/invites", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Origin: "http://localhost:8080",
        Cookie: adminCookie,
      },
      body: JSON.stringify({ label: "Local invite", maxUses: 1 }),
    });
    expect(inviteRes.status).toBe(201);
    const { token: inviteToken } = (await inviteRes.json()) as { token: string };

    const okReg = await app.request("/api/v1/auth/register", {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: "http://localhost:8080" },
      body: JSON.stringify({
        username: "invited_user",
        password: "UserPassword123!",
        inviteToken,
      }),
    });
    expect(okReg.status).toBe(201);

    const reuseReg = await app.request("/api/v1/auth/register", {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: "http://localhost:8080" },
      body: JSON.stringify({
        username: "second_user",
        password: "UserPassword123!",
        inviteToken,
      }),
    });
    expect(reuseReg.status).toBe(403);

    // 9. Switch to approval_required -> new local user is pending & cannot log in until approved
    const modeRes = await app.request("/api/v1/admin/registration", {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        Origin: "http://localhost:8080",
        Cookie: adminCookie,
      },
      body: JSON.stringify({ registrationMode: "approval_required" }),
    });
    expect(modeRes.status).toBe(200);

    const pendingReg = await app.request("/api/v1/auth/register", {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: "http://localhost:8080" },
      body: JSON.stringify({
        username: "waiting_user",
        password: "UserPassword123!",
      }),
    });
    expect(pendingReg.status).toBe(201);
    const pendingBody = (await pendingReg.json()) as {
      user: { id: string };
      pendingApproval: boolean;
    };
    expect(pendingBody.pendingApproval).toBe(true);

    const pendingLogin = await app.request("/api/v1/auth/login/local", {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: "http://localhost:8080" },
      body: JSON.stringify({ identifier: "waiting_user", password: "UserPassword123!" }),
    });
    expect(pendingLogin.status).toBe(403);

    // Approve user via DB/admin and verify login works
    await withSystemBypassRls(ownerConn.db, async (tx) => {
      await tx
        .update(users)
        .set({ approvalStatus: "approved" })
        .where(eq(users.id, pendingBody.user.id));
    });

    const approvedLogin = await app.request("/api/v1/auth/login/local", {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: "http://localhost:8080" },
      body: JSON.stringify({ identifier: "waiting_user", password: "UserPassword123!" }),
    });
    expect(approvedLogin.status).toBe(200);

    // 7. Passwordless magic-link flow under strict PostgreSQL RLS (oryven_app)
    const userCookie = extractSessionCookie(approvedLogin);
    // Changing email without currentPassword is rejected even when instance email is disabled
    const updateEmailMissingPw = await app.request("/api/v1/users/me", {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        Origin: "http://localhost:8080",
        Cookie: userCookie,
      },
      body: JSON.stringify({ email: "waiting_user@example.test" }),
    });
    expect(updateEmailMissingPw.status).toBe(400);

    const updateEmailRes = await app.request("/api/v1/users/me", {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        Origin: "http://localhost:8080",
        Cookie: userCookie,
      },
      body: JSON.stringify({
        email: "waiting_user@example.test",
        currentPassword: "UserPassword123!",
      }),
    });
    expect(updateEmailRes.status).toBe(200);

    const magicReq = await app.request("/api/v1/auth/magic-link/request", {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: "http://localhost:8080" },
      body: JSON.stringify({ email: "waiting_user@example.test" }),
    });
    expect(magicReq.status).toBe(200);

    // Issuing a newer magic token invalidates any previous unconsumed magic token
    const { rawToken: olderMagicToken } = await createAuthActionToken(
      appConn.db,
      pendingBody.user.id,
      "magic_login",
      15,
    );
    const { rawToken: magicToken } = await createAuthActionToken(
      appConn.db,
      pendingBody.user.id,
      "magic_login",
      15,
    );
    const olderVerify = await app.request("/api/v1/auth/magic-link/verify", {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: "http://localhost:8080" },
      body: JSON.stringify({ token: olderMagicToken }),
    });
    expect(olderVerify.status).toBe(401);

    const magicVerify = await app.request("/api/v1/auth/magic-link/verify", {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: "http://localhost:8080" },
      body: JSON.stringify({ token: magicToken }),
    });
    expect(magicVerify.status).toBe(200);
    const magicCookie = extractSessionCookie(magicVerify);

    const meViaMagic = await app.request("/api/v1/auth/me", {
      headers: { Cookie: magicCookie },
    });
    expect(meViaMagic.status).toBe(200);

    // Single-use token cannot be replayed
    const replayVerify = await app.request("/api/v1/auth/magic-link/verify", {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: "http://localhost:8080" },
      body: JSON.stringify({ token: magicToken }),
    });
    expect(replayVerify.status).toBe(401);

    // 8. Change password + revoke other sessions + invalidate pending magic tokens under strict RLS
    const { rawToken: preChangeMagicToken } = await createAuthActionToken(
      appConn.db,
      pendingBody.user.id,
      "magic_login",
      15,
    );
    const changePw = await app.request("/api/v1/users/me/password", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Origin: "http://localhost:8080",
        Cookie: magicCookie,
      },
      body: JSON.stringify({
        currentPassword: "UserPassword123!",
        newPassword: "UpdatedPassword456!",
        revokeOtherSessions: true,
      }),
    });
    expect(changePw.status).toBe(200);

    // Pending magic token issued before password change is now invalidated
    const postChangeMagicVerify = await app.request("/api/v1/auth/magic-link/verify", {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: "http://localhost:8080" },
      body: JSON.stringify({ token: preChangeMagicToken }),
    });
    expect(postChangeMagicVerify.status).toBe(401);

    // Old session revoked, current magic session stays valid
    const oldSessionCheck = await app.request("/api/v1/auth/me", {
      headers: { Cookie: userCookie },
    });
    expect(oldSessionCheck.status).toBe(401);

    const currentSessionCheck = await app.request("/api/v1/auth/me", {
      headers: { Cookie: magicCookie },
    });
    expect(currentSessionCheck.status).toBe(200);

    // 9. Email change requires magic-link confirmation when instance email is enabled
    await ownerConn.db
      .insert(instanceEmailSettings)
      .values({ id: 1, enabled: true, provider: "smtp", fromAddress: "noreply@example.test" })
      .onConflictDoUpdate({
        target: instanceEmailSettings.id,
        set: { enabled: true, provider: "smtp", fromAddress: "noreply@example.test" },
      });

    // Missing current password rejected when user has a local password
    const missingPwEmailReq = await app.request("/api/v1/users/me", {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        Origin: "http://localhost:8080",
        Cookie: magicCookie,
      },
      body: JSON.stringify({ email: "confirmed_new@example.test" }),
    });
    expect(missingPwEmailReq.status).toBe(400);

    // Wrong current password rejected
    const wrongPwEmailReq = await app.request("/api/v1/users/me", {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        Origin: "http://localhost:8080",
        Cookie: magicCookie,
      },
      body: JSON.stringify({
        email: "confirmed_new@example.test",
        currentPassword: "WrongPassword999!",
      }),
    });
    expect(wrongPwEmailReq.status).toBe(401);

    const changeEmailReq = await app.request("/api/v1/users/me", {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        Origin: "http://localhost:8080",
        Cookie: magicCookie,
      },
      body: JSON.stringify({
        email: "confirmed_new@example.test",
        currentPassword: "UpdatedPassword456!",
      }),
    });
    expect(changeEmailReq.status).toBe(200);
    const changeEmailBody = (await changeEmailReq.json()) as {
      email: string | null;
      pendingEmail?: string | null;
    };
    expect(changeEmailBody.email).toBe("waiting_user@example.test");
    expect(changeEmailBody.pendingEmail).toBe("confirmed_new@example.test");

    const { rawToken: confirmToken } = await createAuthActionToken(
      appConn.db,
      pendingBody.user.id,
      "email_verify",
      30,
      "confirmed_new@example.test",
    );

    // Tampered email with valid token must fail
    const tamperedConfirm = await app.request("/api/v1/auth/email-change/confirm", {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: "http://localhost:8080" },
      body: JSON.stringify({ token: confirmToken, email: "attacker@example.test" }),
    });
    expect(tamperedConfirm.status).toBe(401);

    // Matching email + token updates user email
    const validConfirm = await app.request("/api/v1/auth/email-change/confirm", {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: "http://localhost:8080" },
      body: JSON.stringify({ token: confirmToken, email: "confirmed_new@example.test" }),
    });
    expect(validConfirm.status).toBe(200);

    const meAfterConfirm = await app.request("/api/v1/auth/me", {
      headers: { Cookie: magicCookie },
    });
    const meAfterBody = (await meAfterConfirm.json()) as { user: { email: string | null } };
    expect(meAfterBody.user.email).toBe("confirmed_new@example.test");

    // Clean up email settings
    await ownerConn.db
      .update(instanceEmailSettings)
      .set({ enabled: false, provider: "disabled" })
      .where(eq(instanceEmailSettings.id, 1));
  });
});
