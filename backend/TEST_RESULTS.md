# Repo-Pilot test results

## Test run

## Summary

| Repo | Ingest | Embed | Search | Ask | Map | Impact | Tour | Compare |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| itsdangerous | | | | | | | | |
| requests | | | | | | | | |
| httpx | | | | | | | | |
| click | | | | | | | | |
| Edge cases | | | | | | | | |

Fill each cell with passed/total, for example `3/4`.

## 1. itsdangerous

URL `https://github.com/pallets/itsdangerous`, ref `2.2.0`, older ref for Compare `2.1.2`.

### Ingest and Embed

| Step | Expected | Actual (files, chunks, time) | Result | Notes |
| --- | --- | --- | --- | --- |
| Ingest `2.2.0` | status ready, cached false | | | |
| Ingest `2.2.0` again | cached true, instant | | | |
| Generate embeddings | all chunks embedded; second click embeds 0 | | | |
| Ingest `2.1.2` (for Compare) | status ready | | | |
| Generate embeddings for `2.1.2` | all chunks embedded | | | |

### Search

| Query | Mode | Expected top results | Actual top 3 | Result | Notes |
| --- | --- | --- | --- | --- | --- |
| timestamp expiry max_age | keyword | timed.py: TimestampSigner.validate / unsign | | | |
| how is the signature verified | keyword | signer.py: Signer.verify_signature | | | |
| check that a token was not tampered with | semantic | signer.py: verify_signature or unsign | | | |
| url safe serializer | hybrid | url_safe.py, sources keyword + semantic | | | |

### Ask

| Question | Detail | Expected citations | Actual (files cited, grounded?, invalid?) | Result | Notes |
| --- | --- | --- | --- | --- | --- |
| How does Signer create and verify a signature? | detailed | signer.py get_signature, verify_signature, unsign | | | |
| How does TimestampSigner reject expired tokens? | detailed | timed.py unsign (max_age), exc.py SignatureExpired | | | |
| Which key derivation methods does Signer support, and which is the default? | detailed | signer.py derive_key: concat, django-concat (default), hmac, none | | | |
| How does itsdangerous store data in a database? | detailed | Says the code doesn't show this; grounded false, nothing invented | | | |

### Map

| Check | - | Expected | Actual | Result | Notes |
| --- | --- | --- | --- | --- | --- |
| Map tab overview | - | Public API src/itsdangerous/__init__.py; core starts exc.py, encoding.py, serializer.py, signer.py | | | |
| File: src/itsdangerous/encoding.py | - | Imported by serializer.py, signer.py, timed.py | | | |

### Impact

| File :: symbol | - | Expected | Actual (direct / indirect / tests) | Result | Notes |
| --- | --- | --- | --- | --- | --- |
| src/itsdangerous/encoding.py :: want_bytes | - | 4 direct: serializer.py, signer.py, timed.py, 1 test | | | |
| src/itsdangerous/signer.py :: Signer | - | 5 direct: serializer.py, timed.py, 3 tests | | | |
| src/itsdangerous/timed.py :: TimestampSigner | - | 1 direct (a test); same-file use not counted | | | |

### Tour

| Check | - | Expected | Actual (stops, grounded?, cached?) | Result | Notes |
| --- | --- | --- | --- | --- | --- |
| Tour tab (6 stops) | - | Stop 1 = __init__.py (Public API), every stop cited, Grounded; reload = cached | | | |

### Compare

| Question | Versions | Expected | Actual (changed files, cites both?) | Result | Notes |
| --- | --- | --- | --- | --- | --- |
| How did the __version__ attribute change? | 2.1.2 -> 2.2.0 | __init__.py modified; old __version__ = "2.1.2", new __getattr__ deprecation; cites both | | | |
| How did Serializer.dumps and its type hints change? | 2.1.2 -> 2.2.0 | serializer.py modified; old and new dumps cited | | | |

### Answer quality notes

Rate the Ask, Tour and Compare answers from 1 (wrong or vague) to 5 (correct, specific, well cited), and note anything surprising.

| Answer | Score (1-5) | What was good or wrong |
| --- | --- | --- |
| | | |
| | | |

# **1. itsdangerous**

URL `https://github.com/pallets/itsdangerous`, ref `2.2.0`, older ref for Compare `2.1.2`.

### **Ingest and Embed**

| Step                            | Expected                                   | Actual (files, chunks, time)                        | Result | Notes                                                                                                   |
| ------------------------------- | ------------------------------------------ | --------------------------------------------------- | ------ | ------------------------------------------------------------------------------------------------------- |
| Ingest `2.2.0`                  | status ready, cached false                 | 58 files, 169 chunks, 244.3s; commit `096c8d4`      | PASS   | 2 binary files skipped.                                                                                 |
| Ingest `2.2.0` again            | cached true, instant                       | Not tested / no result recorded                     | —      |                                                                                                         |
| Generate embeddings             | all chunks embedded; second click embeds 0 | 169/169 embedded; second request embedded 0; 243.1s | PASS   | \~40,995 tokens. Voyage rate limits (10,000 tokens/min, 3 requests/min) caused waiting between batches. |
| Ingest `2.1.2` (for Compare)    | status ready                               | Not recorded                                        | —      |                                                                                                         |
| Generate embeddings for `2.1.2` | all chunks embedded                        | Not recorded                                        | —      |                                                                                                         |

### **Search**

| Query                                    | Mode     | Expected top results                        | Actual top 3                                                  | Result | Notes                                                                       |
| ---------------------------------------- | -------- | ------------------------------------------- | ------------------------------------------------------------- | ------ | --------------------------------------------------------------------------- |
| timestamp expiry max_age                 | keyword  | timed.py: TimestampSigner.validate / unsign | `timed.py:160–167`, `timed.py:64–70`, `timed.py:56–62`        | PASS   | Correct timestamp-related results.                                          |
| how is the signature verified            | keyword  | signer.py: Signer.verify_signature          | `signer.py:227–242`, `signer.py:15–28`, `signer.py:244–256`   | PASS   | Correct signature verification code.                                        |
| check that a token was not tampered with | semantic | signer.py: verify_signature or unsign       | `timed.py`, `signer.py:227–242`                               | PASS   | Correctly found relevant signature verification and timestamp-related code. |
| url safe serializer                      | hybrid   | url_safe.py, sources keyword + semantic     | `url_safe.py:72–76`, `url_safe.py:79–83`, `url_safe.py:15–69` | PASS   | Correct URL-safe serializer results from hybrid search.                     |

### **Ask**

| Question                                                                    | Detail   | Expected citations                                                | Actual (files cited, grounded?, invalid?)                   | Result  | Notes                                                                                                                                                                                                              |
| --------------------------------------------------------------------------- | -------- | ----------------------------------------------------------------- | ----------------------------------------------------------- | ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| How does Signer create and verify a signature?                              | detailed | signer.py get_signature, verify_signature, unsign                 | `signer.py`; grounded, no invalid citations                 | PASS    | Correctly explained signing key derivation, HMAC, signature generation and verification, key rotation, and constant-time comparison.                                                                               |
| How does TimestampSigner reject expired tokens?                             | detailed | timed.py unsign (max_age), exc.py SignatureExpired                | `timed.py` and tests; grounded, no invalid citations        | PASS    | Correctly explained `max_age`, `SignatureExpired`, and `validate`.                                                                                                                                                 |
| Which key derivation methods does Signer support, and which is the default? | detailed | signer.py derive_key: concat, django-concat (default), hmac, none | `signer.py`; grounded, no invalid citations                 | PASS    | Correctly listed all four methods and identified `django-concat` as the default.                                                                                                                                   |
| How does itsdangerous store data in a database?                             | detailed | Says the code doesn't show this; grounded false, nothing invented | Serializer-related snippets; grounded, no invalid citations | PARTIAL | Correctly stated that the library does not implement database storage. However, it cited serializer snippets and marked the answer grounded, rather than returning no citations and `grounded: false` as expected. |

### **Map**

| Check                              | - | Expected                                                                                           | Actual                                                                    | Result | Notes |
| ---------------------------------- | - | -------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------- | ------ | ----- |
| Map tab overview                   | - | Public API src/itsdangerous/**init**.py; core starts exc.py, encoding.py, serializer.py, signer.py | Correctly identified the library, public API entry point, and core files. | PASS   |       |
| File: src/itsdangerous/encoding.py | - | Imported by serializer.py, signer.py, timed.py                                                     | Correctly listed all three importing files with their import lines.       | PASS   |       |

### **Impact**

| File :: symbol                               | - | Expected                                             | Actual (direct / indirect / tests)       | Result | Notes                          |
| -------------------------------------------- | - | ---------------------------------------------------- | ---------------------------------------- | ------ | ------------------------------ |
| src/itsdangerous/encoding.py :: want_bytes   | - | 4 direct: serializer.py, signer.py, timed.py, 1 test | 4 direct users correctly identified.     | PASS   |                                |
| src/itsdangerous/signer.py :: Signer         | - | 5 direct: serializer.py, timed.py, 3 tests           | 5 direct users correctly identified.     | PASS   |                                |
| src/itsdangerous/timed.py :: TimestampSigner | - | 1 direct (a test); same-file use not counted         | 1 direct test user correctly identified. | PASS   | Same-file use was not counted. |

### **Tour**

| Check              | - | Expected                                                                       | Actual (stops, grounded?, cached?)                                                                                               | Result | Notes                             |
| ------------------ | - | ------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------- | ------ | --------------------------------- |
| Tour tab (6 stops) | - | Stop 1 = **init**.py (Public API), every stop cited, Grounded; reload = cached | Correct starting point and core-file sequence; every stop cited and Grounded. Reload returned the same tour with `cached: true`. | PASS   | No additional LLM call on reload. |

### **Compare**

\| Question | Versions | Expected | Actual (changed files, cites both?) | Result | Notes |\
\| --- | --- | --- | --- | --- |\
\| How did the **version** attribute change? | 2.1.2 -> 2.2.0 | **init**.py modified; old **version** = "2.1.2", new **getattr** deprecation; cites both | `src/itsdangerous/__init__.py` marked modified; correctly explained removal of the constant and addition of `__getattr__` with a deprecation warning and package metadata lookup. Cites both versions. | PASS | |\
\| How did Serializer.dumps and its type hints change? | 2.1.2 -> 2.2.0 | serializer.py modified; old and new dumps cited | `src/itsdangerous/serializer.py` marked modified; correctly explained modern union syntax, generic `Serializer`, type-variable return annotation, and added type-ignore comments. Cites both versions. | PASS | Correctly noted that runtime logic stayed the same. |

### **Answer quality notes**

Rate the Ask, Tour and Compare answers from 1 (wrong or vague) to 5 (correct, specific, well cited), and note anything surprising.

| Answer  | Score (1-5) | What was good or wrong                                                                                                                                                                          |
| ------- | ----------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Ask     | 4           | Three technical questions were accurate and well cited. Database question gave the correct answer but was marked grounded and included citations, contrary to the expected ungrounded response. |
| Tour    | 5           | Correct entry point and core-file sequence, citations on every stop, Grounded badge, and caching worked on reload.                                                                              |
| Compare | 5           | Both comparisons correctly identified the changes and cited old and new versions. The explanations were specific and distinguished type-hint changes from runtime behaviour.                    |

## 2. requests

URL `https://github.com/psf/requests`, ref `v2.32.3`, older ref for Compare `v2.32.0`.

### Ingest and Embed

| Step | Expected | Actual (files, chunks, time) | Result | Notes |
| --- | --- | --- | --- | --- |
| Ingest `v2.32.3` | status ready, cached false | | | |
| Ingest `v2.32.3` again | cached true, instant | | | |
| Generate embeddings | all chunks embedded; second click embeds 0 | | | |
| Ingest `v2.32.0` (for Compare) | status ready | | | |
| Generate embeddings for `v2.32.0` | all chunks embedded | | | |

### Search

| Query | Mode | Expected top results | Actual top 3 | Result | Notes |
| --- | --- | --- | --- | --- | --- |
| basic auth header | keyword | auth.py: HTTPBasicAuth, HTTPProxyAuth | | | |
| where is user authentication implemented | keyword | Weak (tests/docs): vocabulary gap | | | |
| where is user authentication implemented | semantic | auth.py, sessions.py rebuild_auth | | | |
| retry redirects | hybrid | sessions.py resolve_redirects, adapters.py max_retries | | | |

### Ask

| Question | Detail | Expected citations | Actual (files cited, grounded?, invalid?) | Result | Notes |
| --- | --- | --- | --- | --- | --- |
| Where is user authentication implemented? | detailed | auth.py _basic_auth_str, HTTPBasicAuth, HTTPDigestAuth; sessions.py rebuild_auth | | | |
| How does a Session follow redirects, and when does it strip the Authorization header? | detailed | sessions.py resolve_redirects, rebuild_auth, should_strip_auth | | | |
| How does HTTPAdapter pick a connection pool and apply TLS verification settings? | detailed | adapters.py get_connection_with_tls_context, build_connection_pool_key_attributes, cert_verify | | | |
| What does get_netrc_auth do? | brief | utils.py get_netrc_auth, a few sentences | | | |

### Map

| Check | - | Expected | Actual | Result | Notes |
| --- | --- | --- | --- | --- | --- |
| Map tab overview | - | Public API src/requests/__init__.py; first core file compat.py (~14 importers) | | | |
| File: src/requests/sessions.py | - | Imports adapters, auth, cookies, models, utils...; imported by api.py | | | |

### Impact

| File :: symbol | - | Expected | Actual (direct / indirect / tests) | Result | Notes |
| --- | --- | --- | --- | --- | --- |
| src/requests/auth.py :: _basic_auth_str | - | Direct: adapters.py, sessions.py, tests/test_requests.py | | | |
| src/requests/utils.py :: get_netrc_auth | - | 1 direct: sessions.py | | | |
| src/requests/models.py :: PreparedRequest | - | sessions.py + tests | | | |
| src/requests/adapters.py :: HTTPAdapter.get_connection_with_tls_context | - | Note: tracked at class level (HTTPAdapter) | | | |

### Tour

| Check | - | Expected | Actual (stops, grounded?, cached?) | Result | Notes |
| --- | --- | --- | --- | --- | --- |
| Tour tab (6 stops) | - | Stop 1 = src/requests/__init__.py, then compat.py and other core files | | | |

### Compare

| Question | Versions | Expected | Actual (changed files, cites both?) | Result | Notes |
| --- | --- | --- | --- | --- | --- |
| How does HTTPAdapter get a connection with TLS settings, and how did that change? | v2.32.0 -> v2.32.3 | adapters.py modified; old _get_connection, new get_connection_with_tls_context; cites both | | | |
| How did TLS verification for a Session's requests change? | v2.32.0 -> v2.32.3 | verify / cert_verify code from both versions | | | |

### Answer quality notes

Rate the Ask, Tour and Compare answers from 1 (wrong or vague) to 5 (correct, specific, well cited), and note anything surprising.

| Answer | Score (1-5) | What was good or wrong |
| --- | --- | --- |
| | | |
| | | |

## 3. httpx

URL `https://github.com/encode/httpx`, ref `0.28.1`, older ref for Compare `0.27.2`.

### Ingest and Embed

| Step | Expected | Actual (files, chunks, time) | Result | Notes |
| --- | --- | --- | --- | --- |
| Ingest `0.28.1` | status ready, cached false | | | |
| Ingest `0.28.1` again | cached true, instant | | | |
| Generate embeddings | all chunks embedded; second click embeds 0 | | | |
| Ingest `0.27.2` (for Compare) | status ready | | | |
| Generate embeddings for `0.27.2` | all chunks embedded | | | |

### Search

| Query | Mode | Expected top results | Actual top 3 | Result | Notes |
| --- | --- | --- | --- | --- | --- |
| proxy configuration | keyword | CHANGELOG.md, _transports/default.py (docs crowd out code) | | | |
| how does a client decide which proxy to use for a url | semantic | _client.py _get_proxy_map, _transport_for_url | | | |
| how are timeouts configured | hybrid | _config.py Timeout, _client.py request | | | |
| digest authentication | keyword | _auth.py DigestAuth | | | |

### Ask

| Question | Detail | Expected citations | Actual (files cited, grounded?, invalid?) | Result | Notes |
| --- | --- | --- | --- | --- | --- |
| How does Client choose which transport to use for a request URL? | detailed | _client.py _transport_for_url + mounts, _utils.py URLPattern | | | |
| How are timeouts configured and passed down to the transport? | detailed | _config.py Timeout, _client.py | | | |
| How does httpx follow redirects? | detailed | _client.py _build_redirect_request, _redirect_url | | | |
| How does DigestAuth answer a 401 challenge? | detailed | _auth.py DigestAuth.auth_flow | | | |

### Map

| Check | - | Expected | Actual | Result | Notes |
| --- | --- | --- | --- | --- | --- |
| Map tab overview | - | Public API httpx/__init__.py; core starts _models.py, _types.py, _exceptions.py, _urls.py | | | |
| File: httpx/_client.py | - | Imports _models, _config, _urls, _auth, _transports, ... | | | |

### Impact

| File :: symbol | - | Expected | Actual (direct / indirect / tests) | Result | Notes |
| --- | --- | --- | --- | --- | --- |
| httpx/_models.py :: Request | - | ~8 direct: _auth.py, _client.py, _exceptions.py, transports; long indirect list | | | |
| httpx/_urls.py :: URL | - | ~6 direct: _api.py, _client.py, _config.py, _models.py, ... | | | |
| httpx/_config.py :: Timeout | - | 1 direct: _client.py | | | |
| httpx/_utils.py :: get_environment_proxies | - | _client.py, tests/test_utils.py | | | |

### Tour

| Check | - | Expected | Actual (stops, grounded?, cached?) | Result | Notes |
| --- | --- | --- | --- | --- | --- |
| Tour tab (6 stops) | - | Stop 1 = httpx/__init__.py, then _models.py, _types.py, ... | | | |

### Compare

| Question | Versions | Expected | Actual (changed files, cites both?) | Result | Notes |
| --- | --- | --- | --- | --- | --- |
| How did proxy configuration on Client change? | 0.27.2 -> 0.28.1 | _client.py modified; old proxies=, new proxy= only; cites both | | | |
| What happened to the app argument for testing WSGI and ASGI apps? | 0.27.2 -> 0.28.1 | Old app deprecation warning cited; says removed or not retrieved, no invented code | | | |
| How did proxy configuration on Client change? (after Swap) | 0.28.1 -> 0.27.2 | Direction reversed: proxy back to proxies | | | |

### Answer quality notes

Rate the Ask, Tour and Compare answers from 1 (wrong or vague) to 5 (correct, specific, well cited), and note anything surprising.

| Answer | Score (1-5) | What was good or wrong |
| --- | --- | --- |
| | | |
| | | |

## 4. click

URL `https://github.com/pallets/click`, ref `8.2.1`, older ref for Compare `8.1.7`.

### Ingest and Embed

| Step | Expected | Actual (files, chunks, time) | Result | Notes |
| --- | --- | --- | --- | --- |
| Ingest `8.2.1` | status ready, cached false | | | |
| Ingest `8.2.1` again | cached true, instant | | | |
| Generate embeddings | all chunks embedded; second click embeds 0 | | | |
| Ingest `8.1.7` (for Compare) | status ready | | | |
| Generate embeddings for `8.1.7` | all chunks embedded | | | |

### Search

| Query | Mode | Expected top results | Actual top 3 | Result | Notes |
| --- | --- | --- | --- | --- | --- |
| shell completion | keyword | shell_completion.py ShellComplete.complete, format_completion | | | |
| how are command line options parsed | keyword | parser.py _OptionParser.parse_args | | | |
| run a different function depending on the word the user typed | semantic | core.py Group.resolve_command or invoke | | | |
| print colored text to the terminal | hybrid | termui.py secho, style; utils.py echo | | | |

### Ask

| Question | Detail | Expected citations | Actual (files cited, grounded?, invalid?) | Result | Notes |
| --- | --- | --- | --- | --- | --- |
| How does Click parse command line options into parameters? | detailed | core.py Command.make_parser, parse_args; parser.py _OptionParser | | | |
| How does a Group find and invoke a subcommand? | detailed | core.py Group.resolve_command, invoke | | | |
| How does shell completion work for bash? | detailed | shell_completion.py BashComplete + source template | | | |
| How does click.echo handle bytes, text and colors? | detailed | utils.py echo, _compat.py helpers | | | |

### Map

| Check | - | Expected | Actual | Result | Notes |
| --- | --- | --- | --- | --- | --- |
| Map tab overview | - | Public API src/click/__init__.py; core starts utils.py, _compat.py, core.py, exceptions.py | | | |
| File: src/click/core.py | - | Large file; check imports and importers look right | | | |

### Impact

| File :: symbol | - | Expected | Actual (direct / indirect / tests) | Result | Notes |
| --- | --- | --- | --- | --- | --- |
| src/click/core.py :: Context | - | ~6 direct: decorators.py, exceptions.py, globals.py, parser.py, shell_completion.py, ... | | | |
| src/click/utils.py :: echo | - | ~6 direct incl. core.py, decorators.py, exceptions.py | | | |
| src/click/exceptions.py :: UsageError | - | core.py, parser.py, termui.py | | | |
| src/click/shell_completion.py :: split_arg_string | - | parser.py, tests/test_parser.py | | | |

### Tour

| Check | - | Expected | Actual (stops, grounded?, cached?) | Result | Notes |
| --- | --- | --- | --- | --- | --- |
| Tour tab (6 stops) | - | Stop 1 = src/click/__init__.py; judge whether the core.py stop is deep enough | | | |

### Compare

| Question | Versions | Expected | Actual (changed files, cites both?) | Result | Notes |
| --- | --- | --- | --- | --- | --- |
| How did MultiCommand and Group change? | 8.1.7 -> 8.2.1 | core.py modified; old Group(MultiCommand), new Group(Command) + deprecation __getattr__ | | | |
| How does CliRunner handle stderr, and what changed? | 8.1.7 -> 8.2.1 | testing.py modified; old mix_stderr param, new without | | | |

### Answer quality notes

Rate the Ask, Tour and Compare answers from 1 (wrong or vague) to 5 (correct, specific, well cited), and note anything surprising.

| Answer | Score (1-5) | What was good or wrong |
| --- | --- | --- |
| | | |
| | | |

## Edge cases

| Case | Expected | Actual | Result | Notes |
| --- | --- | --- | --- | --- |
| Ingest https://gitlab.com/a/b and https://github.com/psf | 400 with a clear message | | | |
| Ingest psf/requests with ref v9.9.9 | GitHub 404 message, no new repo row | | | |
| Semantic search on a repo that was not embedded | 409 telling you to embed; hybrid and Ask still work via keywords | | | |
| Impact for symbol does_not_exist | 404: not defined at the top level | | | |
| POST /repos/compare with base_id = head_id | 400 | | | |
| Compare an itsdangerous snapshot with a requests snapshot | 400: must be the same repository | | | |
| Ask requests: What is the default timeout? | Says there is none and cites timeout handling; no invented number | | | |
| Compare requests v2.31.0 -> v2.32.3 | Known limit: files moved to src/, so all show removed/added | | | |
| Ask or Tour returns 502 'Request too large' | Lower ASK_TOP_K=5 or LLM_MAX_TOKENS=2500 and retry | | | |

## Failures to follow up

List every FAIL or PARTIAL here. These become the first cases of an automated evaluation set.

| # | Repo and ref | Feature | Query | Expected | Got | Suspected cause |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | | | | | | |
