# Build a Complete MCP Server with Security and Monitoring

## Objective

The goal is not just to build an MCP server. It is to design and implement a secure and resilient high-performance integration layer that meets real-world production demands. The architecture must balance strict security and auditability with role-based control and scalability. It should handle thousands of daily interactions while ensuring reliability and observability in a live environment.

## Scenario

You are the lead architect at a consulting company that helps enterprises integrate AI systems with their existing data infrastructure.

Your latest client is a mid-sized e-commerce company that wants to deploy an AI-powered customer service assistant.

The assistant needs to access customer order history and product information and support ticket data to provide personalized help.

The company has strict security requirements. Customer data must be protected and access must be audited and the system must be resilient to failures.

Your task is to build a production-ready MCP server that provides secure and monitored access to customer service data.

This server will be deployed in a production environment with thousands of daily interactions so it must be robust and secure and performant.

## Technical Requirements

The company needs the following

- API key-based authentication with role-based access control
- Comprehensive audit logging of all data access
- Health monitoring and metrics collection
- Graceful error handling and recovery
- Performance optimization for high-traffic scenarios

## Instructions

Build a complete MCP server implementation that demonstrates secure production-ready AI integration patterns with comprehensive monitoring and error handling. The implementation must include the following components.

### 1. Server Architecture and Setup

- Implement a well-structured MCP server class with proper initialization
- Include connection pooling and resource management
- Set up proper logging and configuration management
- Provide clear documentation on server setup and deployment

### 2. Authentication and Authorization

- Implement API key-based authentication
- Create role-based access control for different user types
- Include permission checking for all resource and tool access
- Provide secure error handling that does not leak sensitive information

### 3. Resource Implementation

- Define at least 3 different resource types such as customers and orders and support tickets
- Implement proper URI patterns and schema definitions
- Include data filtering based on user permissions
- Add caching for frequently accessed resources

### 4. Tool Implementation

- Implement at least 2 tools that modify data such as create ticket and update order
- Include input validation and sanitization
- Provide proper error handling and rollback mechanisms
- Add audit logging for all tool executions

### 5. Security Features

- Implement TLS and SSL support for encrypted communications
- Add rate limiting to prevent abuse
- Include comprehensive audit logging
- Provide secure configuration management

### 6. Monitoring and Health Checks

- Implement health check endpoints
- Add metrics collection for performance monitoring
- Include error tracking and alerting
- Provide operational dashboards or monitoring interfaces

### 7. Error Handling and Resilience

- Implement graceful degradation when dependencies fail
- Add circuit breaker patterns for external service calls
- Include proper timeout handling
- Provide comprehensive error logging and recovery

### 8. Performance Optimization

- Implement connection pooling for database access
- Add intelligent caching strategies
- Include asynchronous processing for long-running operations
- Optimize for high-concurrency scenarios

### 9. Documentation and Testing

- Provide comprehensive API documentation
- Include unit tests for core functionality
- Add integration tests for end-to-end workflows
- Provide deployment and configuration guides

### 10. Production Readiness

- Include Docker containerization
- Provide production deployment configurations
- Add monitoring and alerting setup
- Include disaster recovery and backup procedures

## Language and General Requirements

- Use Node.js or Python or another language appropriate for MCP development
- Follow MCP protocol specifications accurately
- Include proper error handling and logging throughout
- Demonstrate understanding of security best practices
- Show consideration for production deployment requirements

## Submission

Submit your complete MCP server implementation as a structured codebase including

- Source code with proper organization and documentation
- Configuration files and deployment scripts
- Test suite demonstrating functionality
- README with setup and deployment instructions
- Architecture documentation explaining design decisions