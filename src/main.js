import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

// 1. إعداد المشهد والكاميرا والـ Renderer
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x87CEEB); // سماء زرقاء

const camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.1, 1000);
camera.position.set(0, 5, 10); 
camera.lookAt(0, 0, 0);

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true; 
document.body.appendChild(renderer.domElement);

// عنصر العداد في الـ HTML
const scoreUI = document.getElementById('scoreUI');

// --- 🌐 دالة انحناء العالم (Shader Modification) ---
function applyCurvature(material) {
    material.onBeforeCompile = (shader) => {
        shader.vertexShader = shader.vertexShader.replace(
            '#include <begin_vertex>',
            `
            #include <begin_vertex>
            transformed.y -= pow(transformed.z * 0.015, 2.0);
            `
        );
    };
}

// --- الإضاءة (Lighting) ---
const ambientLight = new THREE.AmbientLight(0xffffff, 0.6); 
scene.add(ambientLight);

const dirLight = new THREE.DirectionalLight(0xffffff, 1); 
dirLight.position.set(10, 20, 10);
dirLight.castShadow = true; 
scene.add(dirLight);

// --- الأرضية ---
const floorGeo = new THREE.BoxGeometry(10, 1, 200);
const floorMat = new THREE.MeshStandardMaterial({ color: 0x555555 });
applyCurvature(floorMat); 

const floor = new THREE.Mesh(floorGeo, floorMat);
floor.position.set(0, -0.5, -50);
floor.receiveShadow = true; 
scene.add(floor);

// 2. تحميل مجسم اللاعب (GLTF) وإعداد الحركة (AnimationMixer)
const loader = new GLTFLoader();
const player = new THREE.Group();
scene.add(player);

let mixer; // إدارة أنيميشن الشخصية إن وجدت

loader.load('/character.glb', (gltf) => {
    const model = gltf.scene;
    model.scale.set(0.5, 0.5, 0.5); 

    model.traverse((child) => {
        if (child.isMesh) {
            child.castShadow = true;
            applyCurvature(child.material);
        }
    });

    player.add(model);

    if (gltf.animations && gltf.animations.length > 0) {
        mixer = new THREE.AnimationMixer(model);
        const action = mixer.clipAction(gltf.animations[0]);
        action.play();
    }
});

player.position.set(0, 1, 0);

// المسارات وانزلاق Lerp
let currentLane = 0; 
const laneWidth = 3;
let targetX = 0; 

window.addEventListener('keydown', (event) => {
    if (event.key === 'ArrowRight' && currentLane < 1) currentLane++;
    if (event.key === 'ArrowLeft' && currentLane > -1) currentLane--;
    targetX = currentLane * laneWidth; 
});

// 3. العوائق والزينة الجانبية (Trees)
const obstacles = [];
const decorations = [];

function spawnObstacle() {
    const obsGeo = new THREE.BoxGeometry(2, 2, 2);
    const obsMat = new THREE.MeshStandardMaterial({ color: 0xff0000 }); 
    applyCurvature(obsMat); 

    const obstacle = new THREE.Mesh(obsGeo, obsMat);
    obstacle.castShadow = true;
    
    const randomLane = Math.floor(Math.random() * 3) - 1;
    obstacle.position.set(randomLane * laneWidth, 1, -100);
    
    scene.add(obstacle);
    obstacles.push(obstacle);
}

function spawnDecoration() {
    const treeGroupLeft = new THREE.Group();
    const treeGroupRight = new THREE.Group();

    // 1. جذع الشجرة
    const trunkGeo = new THREE.CylinderGeometry(0.2, 0.3, 2);
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x8B4513 });
    applyCurvature(trunkMat);

    // 2. أوراق الشجرة
    const leavesGeo = new THREE.ConeGeometry(1.2, 3, 8);
    const leavesMat = new THREE.MeshStandardMaterial({ color: 0x2e8b57 });
    applyCurvature(leavesMat);

    // شجرة اليسار
    const trunkL = new THREE.Mesh(trunkGeo, trunkMat);
    const leavesL = new THREE.Mesh(leavesGeo, leavesMat);
    leavesL.position.y = 2;
    trunkL.position.y = 1;
    treeGroupLeft.add(trunkL, leavesL);

    // شجرة اليمين
    const trunkR = new THREE.Mesh(trunkGeo, trunkMat);
    const leavesR = new THREE.Mesh(leavesGeo, leavesMat);
    leavesR.position.y = 2;
    trunkR.position.y = 1;
    treeGroupRight.add(trunkR, leavesR);

    treeGroupLeft.position.set(-8, 0, -100);
    treeGroupRight.position.set(8, 0, -100);

    scene.add(treeGroupLeft);
    scene.add(treeGroupRight);

    decorations.push(treeGroupLeft, treeGroupRight);
}

setInterval(() => {
    spawnObstacle();
    spawnDecoration();
}, 1500);

// 4. الفيزياء والاصطدام والسرعة والعداد (Score & Speed Scaling)
let velocityY = 0;
const gravity = -0.015;
let isJumping = false;

window.addEventListener('keydown', (event) => {
    if (event.key === 'ArrowUp' && !isJumping) {
        velocityY = 0.4; 
        isJumping = true;
    }
});

const playerBox = new THREE.Box3();
const obstacleBox = new THREE.Box3();
let isGameOver = false;

let speed = 0.5; 
let score = 0;   
const clock = new THREE.Clock();

// 5. حلقة اللعبة الرئيسية (Game Loop)
function animate() {
    if (isGameOver) return;
    requestAnimationFrame(animate);

    const delta = clock.getDelta();

    if (mixer) mixer.update(delta);

    // انزلاق ناعم بين المسارات (Lerp)
    player.position.x = THREE.MathUtils.lerp(player.position.x, targetX, 0.1);

    // فيزياء القفز والجاذبية
    player.position.y += velocityY;
    velocityY += gravity;
    if (player.position.y <= 1) {
        player.position.y = 1;
        isJumping = false;
        velocityY = 0;
    }

    // زيادة السرعة والـ Score
    speed += 0.0001; 
    score += 1;
    if (scoreUI) scoreUI.innerText = `Score: ${Math.floor(score / 10)}`;

    // تحديث حدود صندوق اللاعب
    playerBox.setFromObject(player);

    // تحريك العوائق وكشف الاصطدام
    for (let i = obstacles.length - 1; i >= 0; i--) {
        let obs = obstacles[i];
        obs.position.z += speed; 
        obstacleBox.setFromObject(obs);

        if (playerBox.intersectsBox(obstacleBox)) {
            isGameOver = true;
            alert(`GAME OVER!\nالنتيجة النهائية (Score): ${Math.floor(score / 10)}`);
        }

        if (obs.position.z > 10) {
            scene.remove(obs);
            obs.geometry.dispose();
            obs.material.dispose();
            obstacles.splice(i, 1);
        }
    }

    // تحريك الأشجار الجانبية وتفريغ الذاكرة
    for (let i = decorations.length - 1; i >= 0; i--) {
        let decoGroup = decorations[i];
        decoGroup.position.z += speed;

        if (decoGroup.position.z > 10) {
            scene.remove(decoGroup);
            decoGroup.traverse((child) => {
                if (child.isMesh) {
                    child.geometry.dispose();
                    child.material.dispose();
                }
            });
            decorations.splice(i, 1);
        }
    }

    renderer.render(scene, camera);
}

animate();