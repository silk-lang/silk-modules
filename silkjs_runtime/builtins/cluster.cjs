'use strict'
const cluster = require('node:cluster')
const net = require('node:net')
const assert = require('node:assert/strict')
const host = '127.0.0.1'
if (cluster.isWorker) {
  net.createServer(socket => socket.end(String(process.pid))).listen(0, host)
} else {
  const workers = []
  const close = () => {
    for (const worker of workers) if (worker.isConnected()) worker.disconnect()
  }
  const timeout = setTimeout(() => {
    for (const worker of workers) if (!worker.isDead()) worker.kill()
    throw new Error('Cluster rotation deadline')
  }, 15000)
  function start() {
    const worker = cluster.fork()
    workers.push(worker)
    return new Promise((resolve, reject) => {
      worker.once('listening', address => resolve(address.port))
      worker.once('error', reject)
    })
  }
  function request(port) {
    return new Promise((resolve, reject) => {
      const socket = net.connect(port, host)
      let value = ''
      socket.on('data', bytes => { value += bytes })
      socket.once('end', () => resolve(Number(value)))
      socket.once('error', reject)
    })
  }
  async function check() {
    cluster.schedulingPolicy = cluster.SCHED_RR
    const port = await start()
    assert.equal(await start(), port)
    for (let i = 0; i < 8; i++) {
      assert.equal(await request(port), workers[i % 2].process.pid)
    }
    console.log('TCP connections alternate between cluster workers')
  }
  check().catch(error => {
    process.exitCode = 1
    console.error(error)
  }).finally(() => {
    clearTimeout(timeout)
    close()
  })
}
