/**
* Copyright © 2019-2024 contains code contributed by Orange SA, authors: Denis Barbaron - Licensed under the Apache license 2.0
**/

import http from 'http'

import express from 'express'
import cookieSession from 'cookie-session'
import bodyParser from 'body-parser'
import serveStatic from 'serve-static'
// csurf exports the middleware factory directly up to 1.15.0 and as an ESM
// default from 1.16.1 on. Accept both, the declared range allows both.
import * as csurf from '@dr.pogodin/csurf'
var csrf = csurf.default || (csurf as unknown as typeof csurf.default)
import Promise from 'bluebird'
import * as basicAuth from 'basic-auth'

import logger from '../../util/logger.js'
import requtil from '../../util/requtil.js'
import jwtutil from '../../util/jwtutil.js'
import pathutil from '../../util/pathutil.js'
import urlutil from '../../util/urlutil.js'
import lifecycle from '../../util/lifecycle.js'
import cookieutil, {type CookieUnitOptions} from '../../util/cookieutil.js'

import dbapi from '../../db/api.js'
import * as leniuauth from '../../util/leniuauth.js'

interface MockAuthOptions extends CookieUnitOptions {
  port: number
  secret: string
  ssid: string
  appUrl: string
  mock: {
    useBasicAuth?: boolean
    basicAuth: {
      username?: string
      password?: string
    }
  }
}

export default function(options: MockAuthOptions) {
  var log = logger.createLogger('auth-mock')
  var app = express()
  var server = Promise.promisifyAll(http.createServer(app))

  cookieutil.warnIfInsecureSameSiteNone(options, log)

  lifecycle.observe(function() {
    log.info('Waiting for client connections to end')
    return server.closeAsync()
      .catch(function() {
        // Okay
      })
  })

  // BasicAuth Middleware
  var basicAuthMiddleware = function(
    req: express.Request
  , res: express.Response
  , next: express.NextFunction
  ) {
    function unauthorized(res: express.Response) {
      res.set('WWW-Authenticate', 'Basic realm=Authorization Required')
      return res.sendStatus(401)
    }

    var header = req.headers.authorization
    var user = header ? basicAuth.parse(header) : null

    if (!user || !user.name || !user.pass) {
      return unauthorized(res)
    }

    if (user.name === options.mock.basicAuth.username &&
        user.pass === options.mock.basicAuth.password) {
      return next()
    }
    else {
      return unauthorized(res)
    }
  }

  app.set('view engine', 'pug')
  app.set('views', pathutil.resource('auth/mock/views'))
  app.set('strict routing', true)
  app.set('case sensitive routing', true)
  if (cookieutil.needsProxyTrust(options)) {
    app.set('trust proxy', true)
  }

  app.use(cookieSession(cookieutil.sessionOptions({
    ssid: options.ssid
  , secret: options.secret
  , cookieSameSite: options.cookieSameSite
  , cookieSecure: options.cookieSecure
  })))
  app.use(bodyParser.json())
  app.use(csrf())
  app.use('/static/auth/mock', serveStatic(pathutil.resource('auth/mock')))
  app.use('/static/logo', serveStatic(pathutil.resource('common/logo')))

  app.use(function(req, res, next) {
    res.cookie('XSRF-TOKEN', req.csrfToken(), cookieutil.xsrfCookieOptions(options, req))
    next()
  })

  if (options.mock.useBasicAuth) {
    app.use(basicAuthMiddleware)
  }

  app.disable('x-powered-by')

  app.get('/', function(req, res) {
    res.redirect('/auth/mock/')
  })

  app.get('/auth/contact', function(req, res) {
    dbapi.getRootGroup().then(function(group) {
      res.status(200)
        .json({
          success: true
        , contact: group.owner
        })
    })
    .catch(function(err) {
      log.error('Unexpected error', err.stack)
      res.status(500)
        .json({
          success: false
        , error: 'ServerError'
        })
      })
  })

  app.get('/auth/mock/', function(req, res) {
    res.render('index')
  })

  // 乐牛：中文姓名 + 密码登录。账号要先由管理员建好，登录页不能注册；连续输错 5 次锁 10 分钟；
  // 管理员设的初始密码或重置的密码，第一次登录要先改密码（带 newPassword 再提交一次）
  app.post('/auth/api/v1/mock', requtil.validators.mockLoginValidator, function(
    req: express.Request
  , res: express.Response
  ) {
    var log = logger.createLogger('auth-mock')
    log.setLocalIdentifier(req.ip)
    if (!req.accepts(['json'])) {
      res.sendStatus(406)
      return
    }
    const fail = (error: string, extra: Record<string, unknown> = {}) =>
      res.status(400).json({success: false, error, ...extra})
    requtil.validate(req)
      .then(async function() {
        const emails = await leniuauth.findEmailsByName(req.body.username)
        if (emails.length > 1) {
          fail('DuplicateNameError')
          return
        }
        const email = emails[0] || `unknown:${String(req.body.username).trim()}`
        const locked = leniuauth.lockedFor(email)
        if (locked) {
          log.warn('Locked account "%s"', email)
          fail('LockedError', {minutes: Math.ceil(locked / 60000)})
          return
        }
        const user = emails[0] ? await dbapi.loadUser(email) : null
        const ok = Boolean(user) && await leniuauth.checkPassword(email, req.body.password)
        if (!ok) {
          leniuauth.recordFailure(email)
          log.warn('Authentication failure for "%s"', email)
          fail('InvalidCredentialsError')
          return
        }
        if (await leniuauth.mustChangePassword(email)) {
          const newPassword = req.body.newPassword
          if (newPassword === undefined || newPassword === null || newPassword === '') {
            fail('MustChangePasswordError', {minLength: leniuauth.MIN_PASSWORD_LENGTH})
            return
          }
          if (!leniuauth.isValidPassword(newPassword) || newPassword === req.body.password) {
            fail('WeakNewPasswordError', {minLength: leniuauth.MIN_PASSWORD_LENGTH})
            return
          }
          await leniuauth.setPassword(email, newPassword, false)
          log.info('Password changed on first login for "%s"', email)
        }
        leniuauth.recordSuccess(email)
        log.info('Authenticated "%s"', email)
        var token = jwtutil.encode({
          payload: {
            email: user!.email
          , name: user!.name
          }
        , secret: options.secret
        , header: {
            exp: Date.now() + 24 * 3600 * 1000
          }
        })
        res.status(200).json({
          success: true
        , redirect: urlutil.addParams(options.appUrl, {
            jwt: token
          })
        })
      })
      .catch(requtil.ValidationError, function(err) {
        res.status(400).json({
          success: false
        , error: 'ValidationError'
        , validationErrors: err.errors
        })
      })
      .catch(function(err) {
        log.error('Unexpected error', err?.stack || err)
        res.status(500).json({success: false, error: 'ServerError'})
      })
  })

  // 乐牛：部署时用 LENIU_ADMIN_PASSWORD 给管理员设初始密码（管理员还没有密码时才设）
  const adminPassword = process.env.LENIU_ADMIN_PASSWORD
  const adminEmail = process.env.STF_ADMIN_EMAIL
  if (adminPassword && adminEmail) {
    leniuauth.hasPassword(adminEmail)
      .then(function(exists) {
        return exists ? null : leniuauth.setPassword(adminEmail, adminPassword).then(function() {
          log.info('Initial administrator password set for "%s"', adminEmail)
        })
      })
      .catch(function(err) {
        log.error('Failed to set administrator password', err?.stack || err)
      })
  }

  server.listen(options.port)
  log.info('Listening on port %d', options.port)
}
