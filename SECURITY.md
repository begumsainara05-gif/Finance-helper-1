# Security policy

## Supported versions
Only the actively maintained default branch is currently supported. No production release has been declared.

## Reporting a vulnerability
Do not publish exploit details, credentials, customer records or sensitive logs in public issues. Use GitHub's private vulnerability reporting feature for this repository if enabled. If it is not enabled, the repository owner must configure a monitored private reporting channel before inviting external security reports.

## Scope
Potential issues include authentication/authorization bypass, cross-tenant access, injection, unsafe file handling, sensitive data exposure, dependency vulnerabilities and insecure configuration.

## Response
A responsible maintainer should acknowledge reports, assess impact, coordinate a fix and publish a disclosure only after a remediation plan is agreed. No response-time SLA is currently promised.

## Data boundary
Do not test against real customer or taxpayer data. Use synthetic fixtures and isolated test environments only.
