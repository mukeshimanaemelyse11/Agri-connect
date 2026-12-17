const bearer = [{ bearerAuth: [] }];
const ok = {
  description: 'Successful response',
  content: {
    'application/json': {
      schema: {
        type: 'object',
        properties: {
          success: { type: 'boolean', example: true },
          data: { type: 'object' }
        }
      }
    }
  }
};
const unauthorized = { description: 'Missing, invalid, or expired bearer token' };
const validationError = { description: 'Validation failed' };
const idParameter = {
  in: 'path',
  name: 'id',
  required: true,
  schema: { type: 'integer', minimum: 1 }
};
const secured = (summary, extra = {}) => ({
  summary,
  security: bearer,
  responses: { '200': ok, '401': unauthorized, '403': { description: 'Insufficient role or ownership' }, '422': validationError, ...extra }
});
const jsonBody = (schema) => ({
  required: true,
  content: { 'application/json': { schema } }
});

export const openapi = {
  openapi: '3.0.3',
  info: {
    title: 'AgriConnect Rwanda API',
    version: '1.0.0',
    description: 'REST API backend for a Rwanda-focused agricultural marketplace. Authentication uses a JWT bearer token.'
  },
  servers: [{ url: '/api/v1', description: 'Current server' }],
  tags: [
    { name: 'Authentication' }, { name: 'Users' }, { name: 'Categories' }, { name: 'Products' },
    { name: 'Orders' }, { name: 'Payments' }, { name: 'Reviews' }, { name: 'Administration' }
  ],
  components: {
    securitySchemes: {
      bearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' }
    },
    schemas: {
      Error: {
        type: 'object',
        properties: {
          success: { type: 'boolean', example: false },
          error: {
            type: 'object',
            properties: { message: { type: 'string' }, details: { type: 'array', items: { type: 'object' } } }
          }
        }
      },
      ProductInput: {
        type: 'object',
        required: ['name', 'categoryId', 'price', 'quantity', 'district'],
        properties: {
          name: { type: 'string', example: 'Irish potatoes' },
          categoryId: { type: 'integer', example: 1 },
          description: { type: 'string' },
          price: { type: 'number', example: 800 },
          quantity: { type: 'integer', example: 50 },
          unit: { type: 'string', example: 'kg' },
          district: { type: 'string', example: 'Musanze' }
        }
      },
      ProductUpdate: {
        type: 'object',
        properties: {
          name: { type: 'string' }, categoryId: { type: 'integer' }, description: { type: 'string' },
          price: { type: 'number' }, quantity: { type: 'integer' }, unit: { type: 'string' }, district: { type: 'string' }
        }
      },
      LoginInput: {
        type: 'object',
        required: ['email', 'password'],
        properties: { email: { type: 'string', format: 'email' }, password: { type: 'string' } }
      },
      CategoryInput: {
        type: 'object',
        required: ['name'],
        properties: { name: { type: 'string' }, description: { type: 'string', nullable: true } }
      },
      CategoryUpdate: {
        type: 'object',
        properties: { name: { type: 'string' }, description: { type: 'string', nullable: true } }
      },
      ProfileInput: {
        type: 'object',
        properties: { fullName: { type: 'string' }, phone: { type: 'string', nullable: true } }
      },
      FarmerProfileInput: {
        type: 'object',
        required: ['farmName', 'district'],
        properties: {
          farmName: { type: 'string' }, district: { type: 'string' }, sector: { type: 'string' },
          address: { type: 'string' }, bio: { type: 'string' }
        }
      },
      OrderStatusInput: {
        type: 'object',
        required: ['status'],
        properties: { status: { type: 'string', enum: ['accepted', 'rejected', 'processing', 'completed'] } }
      },
      PaymentInput: {
        type: 'object',
        required: ['method'],
        properties: {
          method: { type: 'string', enum: ['cash', 'mobile_money', 'bank_transfer'] },
          reference: { type: 'string', nullable: true }
        }
      },
      PaymentStatusInput: {
        type: 'object',
        required: ['status'],
        properties: { status: { type: 'string', enum: ['paid', 'failed', 'refunded'] } }
      },
      ReviewInput: {
        type: 'object',
        required: ['productId', 'rating'],
        properties: { productId: { type: 'integer' }, rating: { type: 'integer', minimum: 1, maximum: 5 }, comment: { type: 'string' } }
      },
      UserStatusInput: {
        type: 'object',
        required: ['status'],
        properties: { status: { type: 'string', enum: ['active', 'suspended'] } }
      },
      FarmerVerificationInput: {
        type: 'object',
        required: ['verified'],
        properties: { verified: { type: 'boolean' } }
      }
    }
  },
  paths: {
    '/health/live': { get: { tags: ['Authentication'], summary: 'Check API process liveness', responses: { '200': ok } } },
    '/health/ready': { get: { tags: ['Authentication'], summary: 'Check API and database readiness', responses: { '200': ok, '500': { description: 'Database is unavailable' } } } },
    '/auth/register': {
      post: {
        tags: ['Authentication'], summary: 'Register a farmer or buyer',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['fullName', 'email', 'password', 'role'],
                properties: {
                  fullName: { type: 'string' }, email: { type: 'string', format: 'email' },
                  phone: { type: 'string' }, password: { type: 'string', minLength: 8 },
                  role: { type: 'string', enum: ['farmer', 'buyer'] }, farmName: { type: 'string', description: 'Required for farmers' }
                }
              }
            }
          }
        },
        responses: { '201': ok, '409': { description: 'Email is already registered' }, '422': validationError }
      }
    },
    '/auth/login': {
      post: {
        tags: ['Authentication'], summary: 'Log in and obtain a bearer token',
        requestBody: jsonBody({ $ref: '#/components/schemas/LoginInput' }),
        responses: { '200': ok, '401': unauthorized, '422': validationError }
      }
    },
    '/auth/me': { get: { tags: ['Authentication'], ...secured('Get the authenticated user') } },
    '/users/me': {
      get: { tags: ['Users'], ...secured('Get own profile') },
      patch: {
        tags: ['Users'], ...secured('Update own name and phone', { '422': validationError }),
        requestBody: jsonBody({ $ref: '#/components/schemas/ProfileInput' })
      }
    },
    '/users/me/farmer-profile': {
      get: { tags: ['Users'], ...secured('Get own farmer profile') },
      put: {
        tags: ['Users'], ...secured('Create or update farmer profile details', { '422': validationError }),
        requestBody: jsonBody({ $ref: '#/components/schemas/FarmerProfileInput' })
      }
    },
    '/categories': {
      get: { tags: ['Categories'], summary: 'List active product categories', responses: { '200': ok } },
      post: {
        tags: ['Categories'], ...secured('Create category (admin only)', { '201': ok, '409': { description: 'Category name already exists' } }),
        requestBody: jsonBody({ $ref: '#/components/schemas/CategoryInput' })
      }
    },
    '/categories/{id}': {
      patch: {
        tags: ['Categories'], parameters: [idParameter], ...secured('Update category (admin only)'),
        requestBody: jsonBody({ $ref: '#/components/schemas/CategoryUpdate' })
      },
      delete: { tags: ['Categories'], parameters: [idParameter], ...secured('Deactivate category (admin only)', { '204': { description: 'Category deactivated' } }) }
    },
    '/products': {
      get: {
        tags: ['Products'], summary: 'List, search, and filter active products',
        parameters: [
          { in: 'query', name: 'q', schema: { type: 'string' } },
          { in: 'query', name: 'categoryId', schema: { type: 'integer' } },
          { in: 'query', name: 'district', schema: { type: 'string' } },
          { in: 'query', name: 'minPrice', schema: { type: 'number' } },
          { in: 'query', name: 'maxPrice', schema: { type: 'number' } },
          { in: 'query', name: 'sort', schema: { type: 'string', enum: ['newest', 'price_asc', 'price_desc'] } },
          { in: 'query', name: 'page', schema: { type: 'integer', default: 1 } },
          { in: 'query', name: 'limit', schema: { type: 'integer', default: 20, maximum: 100 } }
        ],
        responses: { '200': ok, '422': validationError }
      },
      post: {
        tags: ['Products'], ...secured('Create product (farmer only)', { '201': ok }),
        requestBody: {
          required: true,
          content: { 'application/json': { schema: { $ref: '#/components/schemas/ProductInput' } } }
        }
      }
    },
    '/products/{id}': {
      get: { tags: ['Products'], parameters: [idParameter], summary: 'Get product and farmer details', responses: { '200': ok, '404': { description: 'Not found' } } },
      patch: {
        tags: ['Products'], parameters: [idParameter], ...secured('Update own product (farmer only)'),
        requestBody: jsonBody({ $ref: '#/components/schemas/ProductUpdate' })
      },
      delete: { tags: ['Products'], parameters: [idParameter], ...secured('Deactivate own product (farmer only)', { '204': { description: 'Product deactivated' } }) }
    },
    '/products/{id}/image': {
      post: {
        tags: ['Products'], parameters: [idParameter], ...secured('Upload JPEG, PNG, or WebP product image (max 5 MB)'),
        requestBody: {
          required: true,
          content: {
            'multipart/form-data': {
              schema: {
                type: 'object',
                required: ['image'],
                properties: { image: { type: 'string', format: 'binary' } }
              }
            }
          }
        },
        responses: { '201': ok, '422': validationError }
      }
    },
    '/products/farmer/mine': { get: { tags: ['Products'], ...secured('List own products (farmer only)') } },
    '/orders': {
      get: { tags: ['Orders'], ...secured('List own received or placed orders') },
      post: {
        tags: ['Orders'], ...secured('Place an order as buyer (products must belong to one farmer)', { '201': ok, '409': { description: 'Insufficient stock' } }),
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['items'],
                properties: {
                  items: {
                    type: 'array',
                    items: {
                      type: 'object',
                      required: ['productId', 'quantity'],
                      properties: {
                        productId: { type: 'integer' },
                        quantity: { type: 'integer' }
                      }
                    }
                  }
                }
              }
            }
          }
        }
      }
    },
    '/orders/{id}': { get: { tags: ['Orders'], parameters: [idParameter], ...secured('Get order detail; buyer or assigned farmer only', { '404': { description: 'Not found' } }) } },
    '/orders/{id}/cancel': { patch: { tags: ['Orders'], parameters: [idParameter], ...secured('Cancel own pending order as buyer', { '409': { description: 'Order is no longer cancellable' } }) } },
    '/orders/{id}/status': {
      patch: {
        tags: ['Orders'], parameters: [idParameter], ...secured('Advance or reject an order as its assigned farmer', { '409': { description: 'Invalid status transition' } }),
        requestBody: jsonBody({ $ref: '#/components/schemas/OrderStatusInput' })
      }
    },
    '/payments/orders/{id}': {
      post: {
        tags: ['Payments'], parameters: [idParameter], ...secured('Record a pending payment for own accepted order', { '201': ok }),
        requestBody: jsonBody({ $ref: '#/components/schemas/PaymentInput' })
      }
    },
    '/payments/mine': { get: { tags: ['Payments'], ...secured('List own order payments') } },
    '/payments': { get: { tags: ['Payments'], ...secured('List all payments (admin only)') } },
    '/payments/{id}/status': {
      patch: {
        tags: ['Payments'], parameters: [idParameter], ...secured('Record payment outcome or refund (admin only)', { '409': { description: 'Invalid payment transition' } }),
        requestBody: jsonBody({ $ref: '#/components/schemas/PaymentStatusInput' })
      }
    },
    '/reviews/products/{id}': { get: { tags: ['Reviews'], parameters: [idParameter], summary: 'List product reviews', responses: { '200': ok } } },
    '/reviews': {
      post: {
        tags: ['Reviews'], ...secured('Review a product from a completed order (buyer only)', { '201': ok, '403': { description: 'No completed purchase' } }),
        requestBody: jsonBody({ $ref: '#/components/schemas/ReviewInput' })
      }
    },
    '/reviews/{id}': { delete: { tags: ['Reviews'], parameters: [idParameter], ...secured('Delete own review', { '204': { description: 'Review deleted' } }) } },
    '/admin/users': { get: { tags: ['Administration'], ...secured('List users (admin only)') } },
    '/admin/users/{id}/status': {
      patch: {
        tags: ['Administration'], parameters: [idParameter], ...secured('Activate or suspend a user (admin only)'),
        requestBody: jsonBody({ $ref: '#/components/schemas/UserStatusInput' })
      }
    },
    '/admin/farmers/{id}/verification': {
      patch: {
        tags: ['Administration'], parameters: [idParameter], ...secured('Verify or unverify farmer (admin only)'),
        requestBody: jsonBody({ $ref: '#/components/schemas/FarmerVerificationInput' })
      }
    },
    '/admin/orders': { get: { tags: ['Administration'], ...secured('Monitor recent orders (admin only)') } },
    '/admin/stats': { get: { tags: ['Administration'], ...secured('Get marketplace statistics (admin only)') } }
  }
};
