import express from 'express'
import { createServer } from 'node:http'
import { Server } from 'socket.io'
import { exec } from 'child_process'

function openBrowser(url, roomId) {
  // 检查平台并使用合适的命令打开浏览器

  exec(`google-chrome-stable --no-sandbox --no-first-run --disable-sync --password-store=basic --user-data-dir=/tmp/chrome-instance-${roomId} ${url}`)

  // switch (process.platform) {
  //   case 'darwin':
  //     exec(`open ${url}`);
  //     break;
  //   case 'win32':
  //     exec(`start ${url}`);
  //     break;
  //   default:
  //     exec(`xdg-open ${url}`);
  //     break;
  // }
}

// 创建express应用
const app = express()
// 创建http服务器
const server = createServer(app)
// 创建socket.io实例
const io = new Server(server)

const roomIds = {}

// 连接事件处理器
io.on('connection', (socket) => {
  console.log('Client connected socket.id', socket.id)

  io.to(socket.id).emit('connection', socket.id)

  // 加入房间
  socket.on('joinRoom', (dataStr) => {
    const message = JSON.parse(dataStr)

    const type = message.type
    const roomId = message.roomId
    const userId = message.userId
    if (type === 'create') {
      socket.join(roomId)
      const data = {
        userId: socket.id,
        roomId,
        type: 'createStream'
      }

      io.to(roomId).emit('message', JSON.stringify(data))

      roomIds[userId] = roomId

      console.log(`User ${userId} create room ${roomId}`)
    } else if (type === 'join') {
      socket.join(roomId)
      console.log(`User ${userId} join room ${roomId}`)
    }
  })

  // 创建WEBRTC服务
  socket.on('createStream', (roomId) => {
    const data = {
      userId: socket.id,
      roomId,
      type: 'createStreamFinished'
    }

    io.to(roomId).emit('message', JSON.stringify(data))

    // openBrowser(`http://10.1.10.222:5174/${roomId}`, roomId)
    openBrowser(`http://localhost:5174/${roomId}`, roomId)
  })

  // 交换信令信息
  socket.on('message', (data) => {
    console.log('data', data)
  })

  // 监听ICE候选者并发送给对端
  socket.on('ice-candidate', (dataStr) => {
    const data = JSON.parse(dataStr)

    const candidate = data.candidate
    const roomId = data.roomId

    io.to(roomId).emit('ice-candidate', candidate)
    // socket.broadcast.emit('ice-candidate', candidate)
  })

  // 监听offer并发送给对端
  socket.on('offer', (dataStr) => {
    const data = JSON.parse(dataStr)

    const offer = data.offer
    const roomId = data.roomId

    io.to(roomId).emit('offer', offer)
    // socket.broadcast.emit('offer', offer)
  })

  // 监听answer并发送给对端
  socket.on('answer', (dataStr) => {
    const data = JSON.parse(dataStr)

    const answer = data.answer
    const roomId = data.roomId

    io.to(roomId).emit('answer', answer)
    // socket.broadcast.emit('answer', answer)
  })

  // 当客户端断开连接时
  socket.on('disconnect', () => {
    console.log('Client disconnected:', socket.id)
    if (roomIds[socket.id]) {
      exec(`pkill -f chrome --user-data-dir=/tmp/chrome-instance-${roomIds[socket.id]}`)
      destroyRoom(roomIds[socket.id])
      delete roomIds[socket.id]
    }
  })
})

// 解散房间
function destroyRoom(roomId) {
  // 获取房间内的所有 Socket ID
  const room = io.sockets.adapter.rooms.get(roomId)
  if (room) {
    // 遍历所有客户端并强制离开房间
    room.forEach((socketId) => {
      io.sockets.sockets.get(socketId)?.leave(roomId)
    })
    console.log(`房间 ${roomId} 已解散`)
  } else {
    console.log(`房间 ${roomId} 不存在`)
  }
}

// 启动服务器
const PORT = process.env.PORT || 3000
server.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`)
})
