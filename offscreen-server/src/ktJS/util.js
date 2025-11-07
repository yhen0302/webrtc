import {STATE} from './STATE.js'
import * as Bol3D from './main.js'

// 深度克隆
export function cloneDeep(object, deep = true, cacheMap) {
  if (!cacheMap) cacheMap = new WeakMap()
  if (typeof object === 'object' && object !== null) {
    const newObj = new object.constructor()

    cacheMap.set(object, newObj)
    for (const key of Object.keys(object)) {
      // 防止重复引用导致的死循环
      if (cacheMap.has(object[key])) {
        newObj[key] = cacheMap.get(object[key])
        continue
      }

      newObj[key] = deep ? cloneDeep(object[key], deep, cacheMap) : object[key]
    }

    return newObj
  } else return object // 基本数据类型
}

// 加载贴图
export function loadTexture(url) {
  return fetch(url).then( response => {
    return response.blob()
  }).then( blob => {
    return createImageBitmap(blob)
  }).then( bitmap => {
    const texture = new Bol3D.Texture(bitmap)
    texture.needsUpdate = true
    return texture
  })
}

// 加载天空盒材质 
const SKY_RADIUS = 5000
export function loadSkyMaterial(urls, callback) {
  if (urls.length === 6) {
    const arr = []
    const materials = []
    urls.forEach(u => { arr.push(loadTexture(u)) })
    Promise.all(arr).then((list) => {
      list.forEach((l) => {
        const mat = new Bol3D.MeshBasicMaterial({
          map: l,
          side: Bol3D.BackSide,
          fog: false
        })
        l.colorSpace = Bol3D.SRGBColorSpace
        materials.push(mat)
      })
      const geometry = new Bol3D.BoxGeometry(SKY_RADIUS, SKY_RADIUS, SKY_RADIUS)
      callback && callback(geometry , materials)
    })
  }else if(urls.length === 1){
    loadTexture(urls[0]).then( texture => {
      const material = new Bol3D.MeshBasicMaterial({
        map: texture,
        side: Bol3D.BackSide,
        fog: false
      })
      texture.colorSpace = Bol3D.SRGBColorSpace
      const geometry = new Bol3D.SphereGeometry(SKY_RADIUS, 60, 60)
      callback && callback(geometry, material)
    })
    
  }
}



/**
 * 递归生成唯一UUID
 */
export function traverseGenerateUUID(model, pId) {
  model.uuid = `${pId}`

  model.children.forEach((m) => {
    m.uuid = `${pId}_${m.name}`
    if (m.children.length > 0) traverseGenerateUUID(m, m.uuid)
  })
}

// 材质clone
export function cloneMaterial(source) {
  if (source instanceof Array) {
    const materials = []
    source.forEach((mat) => {
      const cloneMat = mat.clone()
      materials.push(cloneMat)
    })
    return materials
  } else {
    const cloneMat = source.clone()
    return cloneMat
  }
}


// 相机动画（传指定state）
const targetPos = new Bol3D.Vector3()
const pos = new Bol3D.Vector3()
let isAnimating = false
// orbit camera
export function cameraAnimation({ cameraState, callback, delayTime = 0, duration = 800, container }) {
  targetPos.set(cameraState.target.x, cameraState.target.y, cameraState.target.z)
  pos.set(cameraState.position.x, cameraState.position.y, cameraState.position.z)

  if (targetPos.distanceTo(container.controls.target) < 0.1 && pos.distanceTo(container.controls.object.position) < 0.1) {
    callback && callback()
    return
  }

  if (isAnimating) return
  isAnimating = true

  container.controls.enabled = false

  let count = 0

  const t1 = new Bol3D.TWEEN.Tween(container.controls.object.position)
    .to(
      {
        x: cameraState.position.x,
        y: cameraState.position.y,
        z: cameraState.position.z
      },
      duration
    )
    .onUpdate(() => {
    })
    .onComplete(() => {
      container.tweenGroup.remove(t1)
      count++

      if (count == 2) {
        container.controls.enabled = true
        isAnimating = false
        callback && callback()
      }
    })

  const t2 = new Bol3D.TWEEN.Tween(container.controls.target)
    .to(
      {
        x: cameraState.target.x,
        y: cameraState.target.y,
        z: cameraState.target.z
      },
      duration
    )
    .onUpdate(() => {
    })
    .onComplete(() => {
      container.tweenGroup.remove(t2)
      count++
      if (count == 2) {
        container.controls.enabled = true
        isAnimating = false
        callback && callback()
      }
    })

  container.tweenGroup.add(t1, t2)
  t1.delay(delayTime).start()
  t2.delay(delayTime).start()

  return t1
}

const DEG_TO_RAD = Math.PI / 180
const RAD_TO_DEG = 180 / Math.PI
export function degToRad(a) {
  return DEG_TO_RAD * a
}
export function radToDeg(a) {
  return RAD_TO_DEG * a
}

// 扁平化节点
export function flattenNodes(node) {
  let result = []
  result.push(node)
  if (node.children) {
    node.children.forEach((n) => {
      result.push(n)
      if (n.children) result = result.concat(flattenNodes(n))
    })
  }

  return result
}


// 根据节点递归更新场景
export function traverseUpdateModelByNode2(nodes, updatedNodes, container) {
  nodes.forEach((node) => {
    updatedNodes.forEach((updatedNode) => {
      if (updatedNode.uuid === node.uuid) {
        if (node && ['Bone', 'SkinnedMesh', 'Mesh', 'Group', 'Object3D'].includes(node.type)) {
          const resultNode = node
          // visibility
          updatedNode.visible = resultNode.visible && resultNode.show
          // object
          if (node.needsUpdate) {
            const { position, scale, rotation } = resultNode.options
            updatedNode.position.set(position[0], position[1], position[2])
            updatedNode.scale.set(scale[0], scale[1], scale[2])
            updatedNode.rotation.set(degToRad(rotation[0]), degToRad(rotation[1]), degToRad(rotation[2]))
          }

          if (['Mesh', "SkinnedMesh"].includes(resultNode.type)) {
            const { castShadow, receiveShadow, bloom } = resultNode.options
            updatedNode.castShadow = castShadow
            updatedNode.receiveShadow = receiveShadow

            if (node.needsUpdate) {
              if (bloom !== undefined) {
                bloom === true ? container.addBloom(updatedNode) : container.removeBloom(updatedNode)
              }

              resultNode.matOptions.forEach((matOption) => {
                const { color, depthTest, depthWrite, opacity, transparent, wireframe, type, side, uuid, name, map } = matOption

                if (updatedNode.material instanceof Array) {
                  updatedNode.material.forEach((mat) => {
                    if (mat.name === name) {
                      if (mat.type !== type) {
                        if (type === 'MeshStandardMaterial') {
                          mat = new Bol3D.MeshStandardMaterial()
                          mat.envMap = container.envMap
                        } else if (type === 'GradientMaterial') {
                          mat = new Bol3D.PrimitiveMaterial.BaseBuildingGradientMaterial({
                            bufferAttribute: updatedNode.geometry.attributes.position
                          })
                        } else if (type === 'StripeMaterial') {
                          mat = new Bol3D.PrimitiveMaterial.BaseBuildingStripeMaterial({
                            bufferAttribute: updatedNode.geometry.attributes.position
                          })
                        } else if (type === 'BuildingMaterial') {
                          mat = new Bol3D.PrimitiveMaterial.BaseBuildingMaterial({
                            bufferAttribute: updatedNode.geometry.attributes.position
                          })
                          mat.envMap = container.envMap
                          mat.uniforms.envMap.value = container.envMap
                        } else if (type === 'MeshBasicMaterial') {
                          mat = new Bol3D.MeshBasicMaterial()
                        } else if (type === 'MeshPhysicalMaterial') {
                          mat = new Bol3D.MeshPhysicalMaterial()
                        } else if (type === 'MeshPhongMaterial') {
                          mat = new Bol3D.MeshPhongMaterial()
                        } else if (type === 'MeshLambertMaterial') {
                          mat = new Bol3D.MeshLambertMaterial()
                        }
                      }

                      mat.uuid = uuid
                      mat.depthTest = depthTest
                      mat.depthWrite = depthWrite
                      mat.transparent = transparent
                      mat.wireframe = wireframe
                      mat.side = side

                      if (type === 'MeshStandardMaterial') {
                        const {
                          roughness,
                          metalness,
                          envMapIntensity,
                          aoMapIntensity,
                          lightMapIntensity,
                          emissive,
                          emissiveIntensity,
                          roughnessMap,
                          metalnessMap,
                          aoMap,
                          lightMap,
                          emissiveMap,
                          normalScale,
                          normalMap,
                          alphaMap,
                          envMapRotation
                        } = matOption.extends
                        mat.color.set(color)
                        // mat.color.convertSRGBToLinear()
                        mat.opacity = opacity
                        if (map !== '') updateMaterialTexture(mat, 'map', map, container)
                        mat.roughness = roughness
                        if (roughnessMap !== '') updateMaterialTexture(mat, 'roughnessMap', roughnessMap, container)
                        mat.metalness = metalness
                        if (metalnessMap !== '') updateMaterialTexture(mat, 'metalnessMap', metalnessMap, container)
                        mat.aoMapIntensity = aoMapIntensity
                        if (aoMap !== '') updateMaterialTexture(mat, 'aoMap', aoMap, container)
                        mat.lightMapIntensity = lightMapIntensity
                        if (lightMap !== '') updateMaterialTexture(mat, 'lightMap', lightMap, container)
                        mat.emissiveIntensity = emissiveIntensity
                        mat.emissive.set(emissive)
                        // mat.emissive.convertSRGBToLinear()
                        if (emissiveMap !== '') updateMaterialTexture(mat, 'emissiveMap', emissiveMap, container)
                        mat.normalScale.set(parseFloat(normalScale[0]), parseFloat(normalScale[1]))
                        if (normalMap !== '') updateMaterialTexture(mat, 'normalMap', normalMap, container)
                        if (alphaMap !== '') updateMaterialTexture(mat, 'alphaMap', alphaMap, container)
                        mat.envMapIntensity = envMapIntensity
                        mat.envMapRotation.set(degToRad(envMapRotation[0]), degToRad(envMapRotation[1]), degToRad(envMapRotation[2]))
                      } else if (type === 'GradientMaterial') {
                        const { emissive, mixColor, minHeight, maxHeight, threshold } = matOption.extends
                        mat.uniforms.color.value.set(color)
                        // mat.uniforms.color.value.convertSRGBToLinear()
                        mat.uniforms.opacity.value = opacity
                        mat.uniforms.emissive.value.set(emissive)
                        // mat.uniforms.emissive.value.convertSRGBToLinear()
                        mat.uniforms.mixColor.value.set(mixColor)
                        // mat.uniforms.mixColor.value.convertSRGBToLinear()
                        // mat.uniforms.minHeight.value = minHeight
                        // mat.uniforms.maxHeight.value = maxHeight
                        // mat.uniforms.threshold.value = threshold
                      } else if (type === 'StripeMaterial') {
                        const { emissiveBase, mixColorBase, emissiveStripe, minHeightBase, maxHeightBase, thresholdBase, minHeightStripe, maxHeightStripe } = matOption.extends
                        mat.uniforms.color.value.set(color)
                        // mat.uniforms.color.value.convertSRGBToLinear()
                        mat.uniforms.opacity.value = opacity
                        mat.uniforms.emissiveBase.value.set(emissiveBase)
                        // mat.uniforms.emissiveBase.value.convertSRGBToLinear()
                        mat.uniforms.mixColorBase.value.set(mixColorBase)
                        // mat.uniforms.mixColorBase.value.convertSRGBToLinear()
                        mat.uniforms.emissiveStripe.value.set(emissiveStripe)
                        // mat.uniforms.emissiveStripe.value.convertSRGBToLinear()
                        // mat.uniforms.minHeightBase.value = minHeightBase
                        // mat.uniforms.maxHeightBase.value = maxHeightBase
                        // mat.uniforms.thresholdBase.value = thresholdBase
                        // mat.uniforms.minHeightStripe.value = minHeightStripe
                        // mat.uniforms.maxHeightStripe.value = maxHeightStripe
                      } else if (type === 'BuildingMaterial') {
                        const { emissive, roughness, stripeColor, metalness, envMapIntensit } = matOption.extends
                        mat.uniforms.roughness.value = roughness
                        mat.uniforms.metalness.value = metalness
                        mat.uniforms.envMapIntensity.value = envMapIntensit
                        mat.uniforms.diffuse.value.set(color)
                        // mat.uniforms.diffuse.value.convertSRGBToLinear()
                        mat.uniforms.emissive.value.set(emissive)
                        // mat.uniforms.emissive.value.convertSRGBToLinear()
                        mat.uniforms.stripeColor.value.set(stripeColor)
                        // mat.uniforms.stripeColor.value.convertSRGBToLinear()
                      } else if (type === 'MeshBasicMaterial') {
                        mat.color.set(color)
                        // mat.color.convertSRGBToLinear()
                        mat.opacity = opacity
                        if (map !== '') updateMaterialTexture(mat, 'map', map, container)
                      } else if (type === 'MeshPhysicalMaterial') {
                        const {
                          roughness,
                          metalness,
                          envMapIntensity,
                          aoMapIntensity,
                          lightMapIntensity,
                          emissive,
                          emissiveIntensity,
                          roughnessMap,
                          metalnessMap,
                          aoMap,
                          lightMap,
                          emissiveMap,
                          normalScale,
                          normalMap,
                          alphaMap,
                          specularIntensity,
                          specularIntensityMap,
                          thickness,
                          thicknessMap,
                          specularColor,
                          specularColorMap,
                          transmission,
                          transmissionMap,
                          envMapRotation
                        } = matOption.extends
                        mat.color.set(color)
                        // mat.color.convertSRGBToLinear()
                        mat.opacity = opacity
                        if (map !== '') updateMaterialTexture(mat, 'map', map, container)
                        mat.roughness = roughness
                        if (roughnessMap !== '') updateMaterialTexture(mat, 'roughnessMap', roughnessMap, container)
                        mat.metalness = metalness
                        if (metalnessMap !== '') updateMaterialTexture(mat, 'metalnessMap', metalnessMap, container)
                        mat.aoMapIntensity = aoMapIntensity
                        if (aoMap !== '') updateMaterialTexture(mat, 'aoMap', aoMap, container)
                        mat.lightMapIntensity = lightMapIntensity
                        if (lightMap !== '') updateMaterialTexture(mat, 'lightMap', lightMap, container)
                        mat.emissiveIntensity = emissiveIntensity
                        mat.emissive.set(emissive)
                        // mat.emissive.convertSRGBToLinear()
                        if (emissiveMap !== '') updateMaterialTexture(mat, 'emissiveMap', emissiveMap, container)
                        mat.normalScale.set(parseFloat(normalScale[0]), parseFloat(normalScale[1]))
                        if (normalMap !== '') updateMaterialTexture(mat, 'normalMap', normalMap, container)
                        if (alphaMap !== '') updateMaterialTexture(mat, 'alphaMap', alphaMap, container)
                        mat.envMapIntensity = envMapIntensity
                        mat.specularIntensity = specularIntensity
                        if (specularIntensityMap !== '') updateMaterialTexture(mat, 'specularIntensityMap', specularIntensityMap, container)
                        mat.thickness = thickness
                        if (thicknessMap !== '') updateMaterialTexture(mat, 'thicknessMap', thicknessMap, container)
                        mat.specularColor.set(specularColor)
                        if (specularColorMap !== '') updateMaterialTexture(mat, 'specularColorMap', specularColorMap, container)
                        mat.transmission = transmission
                        if (transmissionMap !== '') updateMaterialTexture(mat, 'transmissionMap', transmissionMap, container)
                        mat.envMapRotation.set(degToRad(envMapRotation[0]), degToRad(envMapRotation[1]), degToRad(envMapRotation[2]))
                      } else if (type === 'MeshPhongMaterial') {
                        const {
                          envMapIntensity,
                          aoMapIntensity,
                          lightMapIntensity,
                          emissive,
                          emissiveIntensity,
                          aoMap,
                          lightMap,
                          emissiveMap,
                          normalScale,
                          normalMap,
                          alphaMap,
                          envMapRotation,
                          reflectivity,
                          refractionRatio,
                          shininess,
                          specular,
                          specularMap
                        } = matOption.extends
                        mat.color.set(color)
                        // mat.color.convertSRGBToLinear()
                        mat.opacity = opacity
                        if (map !== '') updateMaterialTexture(mat, 'map', map, container)
                        mat.aoMapIntensity = aoMapIntensity
                        if (aoMap !== '') updateMaterialTexture(mat, 'aoMap', aoMap, container)
                        mat.lightMapIntensity = lightMapIntensity
                        if (lightMap !== '') updateMaterialTexture(mat, 'lightMap', lightMap, container)
                        mat.emissiveIntensity = emissiveIntensity
                        mat.emissive.set(emissive)
                        // mat.emissive.convertSRGBToLinear()
                        if (emissiveMap !== '') updateMaterialTexture(mat, 'emissiveMap', emissiveMap, container)
                        mat.normalScale.set(parseFloat(normalScale[0]), parseFloat(normalScale[1]))
                        if (normalMap !== '') updateMaterialTexture(mat, 'normalMap', normalMap, container)
                        if (alphaMap !== '') updateMaterialTexture(mat, 'alphaMap', alphaMap, container)
                        mat.envMapIntensity = envMapIntensity
                        mat.envMapRotation.set(degToRad(envMapRotation[0]), degToRad(envMapRotation[1]), degToRad(envMapRotation[2]))
                        mat.reflectivity = reflectivity
                        mat.refractionRatio = refractionRatio
                        mat.shininess = shininess
                        mat.specular.set(specular)
                        if (specularMap !== '') updateMaterialTexture(mat, 'specularMap', specularMap, container)
                      } else if (type === 'MeshLambertMaterial') {
                        const {
                          envMapIntensity,
                          aoMapIntensity,
                          lightMapIntensity,
                          emissive,
                          emissiveIntensity,
                          aoMap,
                          lightMap,
                          emissiveMap,
                          // normalScale,
                          normalMap,
                          alphaMap,
                          envMapRotation,
                          reflectivity,
                          refractionRatio,
                          specularMap
                        } = matOption.extends
                        mat.color.set(color)
                        // mat.color.convertSRGBToLinear()
                        mat.opacity = opacity
                        if (map !== '') updateMaterialTexture(mat, 'map', map, container)
                        mat.aoMapIntensity = aoMapIntensity
                        if (aoMap !== '') updateMaterialTexture(mat, 'aoMap', aoMap, container)
                        mat.lightMapIntensity = lightMapIntensity
                        if (lightMap !== '') updateMaterialTexture(mat, 'lightMap', lightMap, container)
                        mat.emissiveIntensity = emissiveIntensity
                        mat.emissive.set(emissive)
                        // mat.emissive.convertSRGBToLinear()
                        if (emissiveMap !== '') updateMaterialTexture(mat, 'emissiveMap', emissiveMap, container)
                        // mat.normalScale.set(parseFloat(normalScale[0]), parseFloat(normalScale[1]))
                        if (normalMap !== '') updateMaterialTexture(mat, 'normalMap', normalMap, container)
                        if (alphaMap !== '') updateMaterialTexture(mat, 'alphaMap', alphaMap, container)
                        mat.envMapIntensity = envMapIntensity
                        mat.envMapRotation.set(degToRad(envMapRotation[0]), degToRad(envMapRotation[1]), degToRad(envMapRotation[2]))
                        mat.reflectivity = reflectivity
                        mat.refractionRatio = refractionRatio
                        if (specularMap !== '') updateMaterialTexture(mat, 'specularMap', specularMap, container)
                      }
                    }
                  })
                } else {
                  if (updatedNode.material.type !== type) {
                    if (type === 'MeshStandardMaterial') {
                      updatedNode.material = new Bol3D.MeshStandardMaterial()
                      updatedNode.material.envMap = container.envMap
                    } else if (type === 'GradientMaterial') {
                      updatedNode.material = new Bol3D.PrimitiveMaterial.BaseBuildingGradientMaterial({
                        bufferAttribute: updatedNode.geometry.attributes.position
                      })
                    } else if (type === 'StripeMaterial') {
                      updatedNode.material = new Bol3D.PrimitiveMaterial.BaseBuildingStripeMaterial({
                        bufferAttribute: updatedNode.geometry.attributes.position
                      })
                    } else if (type === 'BuildingMaterial') {
                      updatedNode.material = new Bol3D.PrimitiveMaterial.BaseBuildingMaterial({
                        bufferAttribute: updatedNode.geometry.attributes.position
                      })
                      updatedNode.material.envMap = container.envMap
                      updatedNode.material.uniforms.envMap.value = container.envMap
                    } else if (type === 'MeshBasicMaterial') {
                      updatedNode.material = new Bol3D.MeshBasicMaterial()
                    } else if (type === 'MeshPhysicalMaterial') {
                      updatedNode.material = new Bol3D.MeshPhysicalMaterial()
                    } else if (type === 'MeshPhongMaterial') {
                      updatedNode.material = new Bol3D.MeshPhongMaterial()
                    } else if (type === 'MeshLambertMaterial') {
                      updatedNode.material = new Bol3D.MeshLambertMaterial()
                    }
                  }

                  updatedNode.material.uuid = uuid
                  updatedNode.material.depthTest = depthTest
                  updatedNode.material.depthWrite = depthWrite
                  updatedNode.material.transparent = transparent
                  updatedNode.material.wireframe = wireframe
                  updatedNode.material.side = side

                  if (type === 'MeshStandardMaterial') {
                    const {
                      roughness,
                      metalness,
                      envMapIntensity,
                      aoMapIntensity,
                      lightMapIntensity,
                      emissive,
                      emissiveIntensity,
                      roughnessMap,
                      metalnessMap,
                      aoMap,
                      lightMap,
                      emissiveMap,
                      normalScale,
                      normalMap,
                      alphaMap,
                      envMapRotation
                    } = matOption.extends
                    updatedNode.material.color.set(color)
                    // updatedNode.material.color.convertSRGBToLinear()
                    updatedNode.material.opacity = opacity
                    if (map !== '') updateMaterialTexture(updatedNode.material, 'map', map, container)
                    updatedNode.material.roughness = roughness
                    if (roughnessMap !== '') updateMaterialTexture(updatedNode.material, 'roughnessMap', roughnessMap, container)
                    updatedNode.material.metalness = metalness
                    if (metalnessMap !== '') updateMaterialTexture(updatedNode.material, 'metalnessMap', metalnessMap, container)
                    updatedNode.material.aoMapIntensity = aoMapIntensity
                    if (aoMap !== '') updateMaterialTexture(updatedNode.material, 'aoMap', aoMap, container)
                    updatedNode.material.lightMapIntensity = lightMapIntensity
                    if (lightMap !== '') updateMaterialTexture(updatedNode.material, 'lightMap', lightMap, container)
                    updatedNode.material.emissiveIntensity = emissiveIntensity
                    updatedNode.material.emissive.set(emissive)
                    // updatedNode.material.emissive.convertSRGBToLinear()
                    if (emissiveMap !== '') updateMaterialTexture(updatedNode.material, 'emissiveMap', emissiveMap, container)
                    updatedNode.material.normalScale.set(parseFloat(normalScale[0]), parseFloat(normalScale[1]))
                    if (normalMap !== '') updateMaterialTexture(updatedNode.material, 'normalMap', normalMap, container)
                    if (alphaMap !== '') updateMaterialTexture(updatedNode.material, 'alphaMap', alphaMap, container)
                    updatedNode.material.envMapIntensity = envMapIntensity
                    updatedNode.material.envMapRotation.set(degToRad(envMapRotation[0]), degToRad(envMapRotation[1]), degToRad(envMapRotation[2]))
                  } else if (type === 'GradientMaterial') {
                    const { emissive, mixColor, minHeight, maxHeight, threshold } = matOption.extends
                    updatedNode.material.uniforms.color.value.set(color)
                    // updatedNode.material.uniforms.color.value.convertSRGBToLinear()
                    updatedNode.material.uniforms.opacity.value = opacity
                    updatedNode.material.uniforms.emissive.value.set(emissive)
                    // updatedNode.material.uniforms.emissive.value.convertSRGBToLinear()
                    updatedNode.material.uniforms.mixColor.value.set(mixColor)
                    // updatedNode.material.uniforms.mixColor.value.convertSRGBToLinear()
                    // updatedNode.material.uniforms.minHeight.value = minHeight
                    // updatedNode.material.uniforms.maxHeight.value = maxHeight
                    // updatedNode.material.uniforms.threshold.value = threshold
                  } else if (type === 'StripeMaterial') {
                    const { emissiveBase, mixColorBase, emissiveStripe, minHeightBase, maxHeightBase, thresholdBase, minHeightStripe, maxHeightStripe } = matOption.extends
                    updatedNode.material.uniforms.color.value.set(color)
                    // updatedNode.material.uniforms.color.value.convertSRGBToLinear()
                    updatedNode.material.uniforms.opacity.value = opacity
                    updatedNode.material.uniforms.emissiveBase.value.set(emissiveBase)
                    // updatedNode.material.uniforms.emissiveBase.value.convertSRGBToLinear()
                    updatedNode.material.uniforms.mixColorBase.value.set(mixColorBase)
                    // updatedNode.material.uniforms.mixColorBase.value.convertSRGBToLinear()
                    updatedNode.material.uniforms.emissiveStripe.value.set(emissiveStripe)
                    // updatedNode.material.uniforms.emissiveStripe.value.convertSRGBToLinear()
                    // updatedNode.material.uniforms.minHeightBase.value = minHeightBase
                    // updatedNode.material.uniforms.maxHeightBase.value = maxHeightBase
                    // updatedNode.material.uniforms.thresholdBase.value = thresholdBase
                    // updatedNode.material.uniforms.minHeightStripe.value = minHeightStripe
                    // updatedNode.material.uniforms.maxHeightStripe.value = maxHeightStripe
                  } else if (type === 'BuildingMaterial') {
                    const { emissive, roughness, stripeColor, metalness, envMapIntensity } = matOption.extends
                    updatedNode.material.uniforms.roughness.value = roughness
                    updatedNode.material.uniforms.metalness.value = metalness
                    updatedNode.material.uniforms.envMapIntensity.value = envMapIntensity
                    updatedNode.material.uniforms.diffuse.value.set(color)
                    // updatedNode.material.uniforms.diffuse.value.convertSRGBToLinear()
                    updatedNode.material.uniforms.emissive.value.set(emissive)
                    // updatedNode.material.uniforms.emissive.value.convertSRGBToLinear()
                    updatedNode.material.uniforms.stripeColor.value.set(stripeColor)
                    // updatedNode.material.uniforms.stripeColor.value.convertSRGBToLinear()
                  } else if (type === 'MeshBasicMaterial') {
                    updatedNode.material.color.set(color)
                    // updatedNode.material.color.convertSRGBToLinear()
                    updatedNode.material.opacity = opacity
                    if (map !== '') updateMaterialTexture(updatedNode.material, 'map', map, container)
                  } else if (type === 'MeshPhysicalMaterial') {
                    const {
                      roughness,
                      metalness,
                      envMapIntensity,
                      aoMapIntensity,
                      lightMapIntensity,
                      emissive,
                      emissiveIntensity,
                      roughnessMap,
                      metalnessMap,
                      aoMap,
                      lightMap,
                      emissiveMap,
                      normalScale,
                      normalMap,
                      alphaMap,
                      specularIntensity,
                      specularIntensityMap,
                      thickness,
                      thicknessMap,
                      specularColor,
                      specularColorMap,
                      transmission,
                      transmissionMap,
                      envMapRotation
                    } = matOption.extends
                    updatedNode.material.color.set(color)
                    // updatedNode.material.color.convertSRGBToLinear()
                    updatedNode.material.opacity = opacity
                    if (map !== '') updateMaterialTexture(updatedNode.material, 'map', map, container)
                    updatedNode.material.roughness = roughness
                    if (roughnessMap !== '') updateMaterialTexture(updatedNode.material, 'roughnessMap', roughnessMap, container)
                    updatedNode.material.metalness = metalness
                    if (metalnessMap !== '') updateMaterialTexture(updatedNode.material, 'metalnessMap', metalnessMap, container)
                    updatedNode.material.aoMapIntensity = aoMapIntensity
                    if (aoMap !== '') updateMaterialTexture(updatedNode.material, 'aoMap', aoMap, container)
                    updatedNode.material.lightMapIntensity = lightMapIntensity
                    if (lightMap !== '') updateMaterialTexture(updatedNode.material, 'lightMap', lightMap, container)
                    updatedNode.material.emissiveIntensity = emissiveIntensity
                    updatedNode.material.emissive.set(emissive)
                    // updatedNode.material.emissive.convertSRGBToLinear()
                    if (emissiveMap !== '') updateMaterialTexture(updatedNode.material, 'emissiveMap', emissiveMap, container)
                    updatedNode.material.normalScale.set(parseFloat(normalScale[0]), parseFloat(normalScale[1]))
                    if (normalMap !== '') updateMaterialTexture(updatedNode.material, 'normalMap', normalMap, container)
                    if (alphaMap !== '') updateMaterialTexture(updatedNode.material, 'alphaMap', alphaMap, container)
                    updatedNode.material.envMapIntensity = envMapIntensity
                    updatedNode.material.specularIntensity = specularIntensity
                    if (specularIntensityMap !== '') updateMaterialTexture(updatedNode.material, 'specularIntensityMap', specularIntensityMap, container)
                    updatedNode.material.thickness = thickness
                    if (thicknessMap !== '') updateMaterialTexture(updatedNode.material, 'thicknessMap', thicknessMap, container)
                    updatedNode.material.specularColor.set(specularColor)
                    if (specularColorMap !== '') updateMaterialTexture(updatedNode.material, 'specularColorMap', specularColorMap, container)
                    updatedNode.material.transmission = transmission
                    if (transmissionMap !== '') updateMaterialTexture(updatedNode.material, 'transmissionMap', transmissionMap, container)
                    updatedNode.material.envMapRotation.set(degToRad(envMapRotation[0]), degToRad(envMapRotation[1]), degToRad(envMapRotation[2]))
                  } else if (type === 'MeshPhongMaterial') {
                    const {
                      envMapIntensity,
                      aoMapIntensity,
                      lightMapIntensity,
                      emissive,
                      emissiveIntensity,
                      aoMap,
                      lightMap,
                      emissiveMap,
                      normalScale,
                      normalMap,
                      alphaMap,
                      envMapRotation,
                      reflectivity,
                      refractionRatio,
                      shininess,
                      specular,
                      specularMap
                    } = matOption.extends
                    updatedNode.material.color.set(color)
                    // updatedNode.material.color.convertSRGBToLinear()
                    updatedNode.material.opacity = opacity
                    if (map !== '') updateMaterialTexture(updatedNode.material, 'map', map, container)
                    updatedNode.material.aoMapIntensity = aoMapIntensity
                    if (aoMap !== '') updateMaterialTexture(updatedNode.material, 'aoMap', aoMap, container)
                    updatedNode.material.lightMapIntensity = lightMapIntensity
                    if (lightMap !== '') updateMaterialTexture(updatedNode.material, 'lightMap', lightMap, container)
                    updatedNode.material.emissiveIntensity = emissiveIntensity
                    updatedNode.material.emissive.set(emissive)
                    // updatedNode.material.emissive.convertSRGBToLinear()
                    if (emissiveMap !== '') updateMaterialTexture(updatedNode.material, 'emissiveMap', emissiveMap, container)
                    updatedNode.material.normalScale.set(parseFloat(normalScale[0]), parseFloat(normalScale[1]))
                    if (normalMap !== '') updateMaterialTexture(updatedNode.material, 'normalMap', normalMap, container)
                    if (alphaMap !== '') updateMaterialTexture(updatedNode.material, 'alphaMap', alphaMap, container)
                    updatedNode.material.envMapIntensity = envMapIntensity
                    updatedNode.material.envMapRotation.set(degToRad(envMapRotation[0]), degToRad(envMapRotation[1]), degToRad(envMapRotation[2]))
                    updatedNode.material.reflectivity = reflectivity
                    updatedNode.material.refractionRatio = refractionRatio
                    updatedNode.material.shininess = shininess
                    updatedNode.material.specular.set(specular)
                    if (specularMap !== '') updateMaterialTexture(updatedNode.material, 'specularMap', specularMap, container)
                  } else if (type === 'MeshLambertMaterial') {
                    const {
                      envMapIntensity,
                      aoMapIntensity,
                      lightMapIntensity,
                      emissive,
                      emissiveIntensity,
                      aoMap,
                      lightMap,
                      emissiveMap,
                      // normalScale,
                      normalMap,
                      alphaMap,
                      envMapRotation,
                      reflectivity,
                      refractionRatio,
                      specularMap
                    } = matOption.extends
                    updatedNode.material.color.set(color)
                    // updatedNode.material.color.convertSRGBToLinear()
                    updatedNode.material.opacity = opacity
                    if (map !== '') updateMaterialTexture(updatedNode, 'map', map, container)
                    updatedNode.material.aoMapIntensity = aoMapIntensity
                    if (aoMap !== '') updateMaterialTexture(updatedNode, 'aoMap', aoMap, container)
                    updatedNode.material.lightMapIntensity = lightMapIntensity
                    if (lightMap !== '') updateMaterialTexture(updatedNode, 'lightMap', lightMap, container)
                    updatedNode.material.emissiveIntensity = emissiveIntensity
                    updatedNode.material.emissive.set(emissive)
                    // updatedNode.material.emissive.convertSRGBToLinear()
                    if (emissiveMap !== '') updateMaterialTexture(updatedNode, 'emissiveMap', emissiveMap, container)
                    // updatedNode.material.normalScale.set(parseFloat(normalScale[0]), parseFloat(normalScale[1]))
                    if (normalMap !== '') updateMaterialTexture(updatedNode, 'normalMap', normalMap, container)
                    if (alphaMap !== '') updateMaterialTexture(updatedNode, 'alphaMap', alphaMap, container)
                    updatedNode.material.envMapIntensity = envMapIntensity
                    updatedNode.material.envMapRotation.set(degToRad(envMapRotation[0]), degToRad(envMapRotation[1]), degToRad(envMapRotation[2]))
                    updatedNode.material.reflectivity = reflectivity
                    updatedNode.material.refractionRatio = refractionRatio
                    if (specularMap !== '') updateMaterialTexture(updatedNode, 'specularMap', specularMap, container)
                  }
                }
              })
            }
          }
        } else {
          updatedNode.visible = false
        }
      }
    })
  })
}


// 加载材质纹理
export function updateMaterialTexture(mat, key, imgName, container) {
  if (!container) return

  if (container.materialImages[imgName]) {
    const base64 = container.materialImages[imgName]
    const image = new Image()
    image.src = base64
    if (!mat[key]) {
      const texture = new Bol3D.Texture()
      mat[key] = texture
    }
    mat[key].image = image
    mat[key].needsUpdate = true
    // if (['map, aoMap , emissiveMap'].includes(key)) mat[key].colorSpace = SRGBColorSpace
    mat.needsUpdate = true
  } else {
    loadTexture(container.assetsPath + imgName ).then( texture => {
      mat[key] = texture
      mat[key].needsUpdate = true
      // if (['map, aoMap , emissiveMap'].includes(key)) mat[key].colorSpace = SRGBColorSpace
      mat.needsUpdate = true
    })
  }
}