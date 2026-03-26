import { describe, it, expect, beforeEach } from 'vitest';
import { UpsAuthManager } from '../../src/carriers/ups/auth/ups-auth-manager.js';
import { expectCarrierRejection, StubHttpClient, testUpsConfig } from '../helpers.js';

import oauthFixture from '../fixtures/ups-oauth-response.json';

describe('UPS Auth Lifecycle', () => {
  let httpClient: StubHttpClient;
  let authManager: UpsAuthManager;

  beforeEach(() => {
    httpClient = new StubHttpClient();
    authManager = new UpsAuthManager(testUpsConfig, httpClient);
  });

  describe('token acquisition', () => {
    it('POSTs client-credentials grant with Basic auth derived from client id/secret', async () => {
      httpClient.onPost('/security/v1/oauth/token', {
        status: 200,
        data: oauthFixture,
        headers: {},
      });

      const token = await authManager.getAccessToken();

      expect(token).toBe(oauthFixture.access_token);

      const authCalls = httpClient.getCallsTo('/security/v1/oauth/token');
      expect(authCalls).toHaveLength(1);
      const config = authCalls[0]!.config as { headers?: { Authorization?: string } };
      const expectedCredentials = Buffer.from(
        `${testUpsConfig.clientId}:${testUpsConfig.clientSecret}`,
      ).toString('base64');
      expect(config.headers?.Authorization).toBe(`Basic ${expectedCredentials}`);
      expect(authCalls[0]!.data).toBe('grant_type=client_credentials');
    });

    it('keeps a single token across sequential getAccessToken() calls', async () => {
      httpClient.onPost('/security/v1/oauth/token', {
        status: 200,
        data: oauthFixture,
        headers: {},
      });

      const token1 = await authManager.getAccessToken();
      const token2 = await authManager.getAccessToken();
      const token3 = await authManager.getAccessToken();

      expect(token1).toBe(token2);
      expect(token2).toBe(token3);

      expect(httpClient.getCallsTo('/security/v1/oauth/token')).toHaveLength(1);
    });
  });

  describe('expiry & refresh', () => {
    it('acquires a new token after the cached one falls inside the expiry buffer', async () => {
      const shortLivedToken = {
        ...oauthFixture,
        access_token: 'short_lived_token',
        expires_in: '1',
      };

      const freshToken = {
        ...oauthFixture,
        access_token: 'fresh_token',
        expires_in: '14399',
      };

      httpClient.onPost('/security/v1/oauth/token', {
        status: 200,
        data: shortLivedToken,
        headers: {},
      });

      const token1 = await authManager.getAccessToken();
      expect(token1).toBe('short_lived_token');

      httpClient.reset();
      httpClient.onPost('/security/v1/oauth/token', {
        status: 200,
        data: freshToken,
        headers: {},
      });

      const token2 = await authManager.getAccessToken();
      expect(token2).toBe('fresh_token');
    });

    it('clears cache and forces a new OAuth round-trip on refreshToken()', async () => {
      httpClient.onPost('/security/v1/oauth/token', {
        status: 200,
        data: oauthFixture,
        headers: {},
      });

      await authManager.getAccessToken();

      httpClient.reset();
      httpClient.onPost('/security/v1/oauth/token', {
        status: 200,
        data: {
          ...oauthFixture,
          access_token: 'refreshed_token',
        },
        headers: {},
      });

      const refreshed = await authManager.refreshToken();
      expect(refreshed).toBe('refreshed_token');

      const cached = await authManager.getAccessToken();
      expect(cached).toBe('refreshed_token');
    });
  });

  describe('cache state', () => {
    it('tracks hasValidToken across acquire → clear', async () => {
      expect(authManager.hasValidToken()).toBe(false);

      httpClient.onPost('/security/v1/oauth/token', {
        status: 200,
        data: oauthFixture,
        headers: {},
      });

      await authManager.getAccessToken();
      expect(authManager.hasValidToken()).toBe(true);

      authManager.clearCache();
      expect(authManager.hasValidToken()).toBe(false);
    });
  });

  describe('failure modes', () => {
    it('maps 401 on token endpoint to AUTH_FAILURE', async () => {
      httpClient.onPostHttpError('/security/v1/oauth/token', 401, {
        response: {
          errors: [{ code: '111100', message: 'Invalid client credentials' }],
        },
      });

      await expectCarrierRejection(authManager.getAccessToken(), {
        type: 'AUTH_FAILURE',
        carrier: 'ups',
        retryable: false,
      });
    });

    it('maps missing access_token in 200 body to AUTH_FAILURE', async () => {
      httpClient.onPost('/security/v1/oauth/token', {
        status: 200,
        data: { status: 'approved' },
        headers: {},
      });

      const err = await expectCarrierRejection(authManager.getAccessToken(), {
        type: 'AUTH_FAILURE',
        carrier: 'ups',
        retryable: false,
      });

      expect(err.message).toContain('missing access_token');
    });
  });
});
