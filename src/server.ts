import express from 'express';
import type { Request, Response, NextFunction } from 'express';
import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs'; // Módulo para hash de senha
import jwt from 'jsonwebtoken'; // Módulo para autenticação JWT
import cors from 'cors';
import dotenv from 'dotenv';

dotenv.config();

const app = express();
const prisma = new PrismaClient();
const SECRET_KEY = process.env.JWT_SECRET || "segredo_padrao";

app.use(express.json());
app.use(cors()); // Libera o frontend para conectar

// --- MIDDLEWARE DE AUTENTICAÇÃO ---
interface AuthRequest extends Request {
    user?: any;
}

const authMiddleware = (req: AuthRequest, res: Response, next: NextFunction) => {
    // Rotas Públicas (Login e Cadastro não precisam de token)
    if (req.path === '/login' || req.path === '/register') return next();

    const token = req.headers.authorization?.split(' ')[1];
    if (!token) return res.status(401).json({ error: "Token não fornecido" });

    try {
        const verified = jwt.verify(token, SECRET_KEY);
        req.user = verified;
        next();
    } catch (err) {
        res.status(403).json({ error: "Token inválido" });
    }
};

app.use(authMiddleware);

// --- FUNÇÃO AUXILIAR DE COMPATIBILIDADE ---
const hasCompatibility = (truckTypes: string[], routeTypes: string[]) => {
    if (routeTypes.length === 0) return true;
    return truckTypes.some(t => routeTypes.includes(t)); // Corrigido para some() se precisar de pelo menos um
};

// ================= ROTAS =================

// 1. REGISTRO (CRIAR CONTA)
app.post('/register', async (req: Request, res: Response) => {
    const { name, email, password } = req.body;
    
    const userExists = await prisma.user.findUnique({ where: { email } });
    if (userExists) return res.status(400).json({ error: "E-mail já cadastrado." });

    try {
        const hashedPassword = await bcrypt.hash(password, 10);
        
        const user = await prisma.user.create({
            data: { name, email, password: hashedPassword }
        });
        const token = jwt.sign({ id: user.id, name: user.name }, SECRET_KEY, { expiresIn: '24h' });
        res.json({ token, user: { name: user.name, email: user.email } });
    } catch (error) {
        res.status(500).json({ error: "Erro ao criar conta." });
    }
});

// 2. LOGIN
app.post('/login', async (req: Request, res: Response) => {
    const { email, password } = req.body;
    const user = await prisma.user.findUnique({ where: { email } });
    if (!user) return res.status(400).json({ error: "Credenciais inválidas" });

    const validPass = await bcrypt.compare(password, user.password);
    if (!validPass) return res.status(400).json({ error: "Credenciais inválidas" });

    const token = jwt.sign({ id: user.id, name: user.name }, SECRET_KEY, { expiresIn: '24h' });
    res.json({ token, user: { name: user.name, email: user.email } });
});

// 3. CAMINHÕES (CRUD)
app.get('/trucks', async (req, res) => { 
    const data = await prisma.truck.findMany(); 
    res.json(data); 
});

app.post('/trucks', async (req, res) => {
    try {
        const truck = await prisma.truck.create({ data: req.body });
        res.json(truck);
    } catch (e) { res.status(400).json({ error: "Erro. Placa duplicada?" }); }
});

app.delete('/trucks/:id', async (req: Request, res: Response) => {
    const { id } = req.params;
    try {
        await prisma.truck.delete({ where: { id: parseInt(id) } });
        res.status(204).send();
    } catch (e: any) {
        if (e.code === 'P2003') {
            return res.status(409).json({ error: "Conflito: Este caminhão possui itinerários agendados ou concluídos." });
        }
        res.status(500).json({ error: "Erro ao excluir caminhão." });
    }
});


// 4. PONTOS DE COLETA (CRUD)
app.get('/points', async (req, res) => { 
    const data = await prisma.collectionPoint.findMany(); 
    res.json(data); 
});

app.post('/points', async (req, res) => {
    try {
        const point = await prisma.collectionPoint.create({ data: req.body });
        res.json(point);
    } catch (e) { res.status(400).json({ error: "Erro ao criar ponto." }); }
});

app.delete('/points/:id', async (req: Request, res: Response) => {
    const { id } = req.params;
    try {
        await prisma.collectionPoint.delete({ where: { id: parseInt(id) } });
        res.status(204).send();
    } catch (e: any) {
        if (e.code === 'P2003') {
            return res.status(409).json({ error: "Conflito: Este ponto está sendo usado em uma rota e não pode ser excluído." });
        }
        res.status(500).json({ error: "Erro ao excluir ponto." });
    }
});


// 5. ROTAS (CRUD)
app.get('/routes', async (req, res) => { 
    const data = await prisma.route.findMany({ 
        include: { points: { include: { point: true }}}
    }); 
    res.json(data); 
});

app.post('/routes', async (req, res) => {
    const { name, distanceKm, pointIds } = req.body; 
    
    // Converte array de IDs [1, 2] para estrutura do Prisma
    const routePointsData = pointIds?.map((id: number, index: number) => ({
        pointId: id,
        order: index + 1
    })) || [];

    try {
        const route = await prisma.route.create({
            data: {
                name,
                distanceKm: Number(distanceKm),
                points: { create: routePointsData }
            },
            include: { points: { include: { point: true } } }
        });
        res.json(route);
    } catch (e) { res.status(400).json({ error: "Erro ao criar rota." }); }
});

app.delete('/routes/:id', async (req: Request, res: Response) => {
    const { id } = req.params;
    try {
        // 1. Exclui os pontos associados na tabela intermediária (RoutePoint)
        await prisma.routePoint.deleteMany({ where: { routeId: parseInt(id) } });
        // 2. Exclui a Rota
        await prisma.route.delete({ where: { id: parseInt(id) } });
        res.status(204).send();
    } catch (e: any) {
        if (e.code === 'P2003') {
            return res.status(409).json({ error: "Conflito: Esta rota possui itinerários agendados ou concluídos." });
        }
        res.status(500).json({ error: "Erro ao excluir rota." });
    }
});


// 6. ITINERÁRIOS (AGENDAMENTO / UPDATE STATUS)
app.post('/itineraries', async (req: Request, res: Response) => {
    const { truckId, routeId, date } = req.body; 
    
    const targetDate = new Date(date + "T12:00:00Z"); 

    const truck = await prisma.truck.findUnique({ where: { id: Number(truckId) } });
    const route = await prisma.route.findUnique({ 
        where: { id: Number(routeId) },
        include: { points: { include: { point: true } } }
    });

    if (!truck || !route) return res.status(404).json({ error: "Não encontrado" });

    // Validação de Resíduos
    const routeRequiredTypes = new Set<string>();
    route.points.forEach(rp => {
        rp.point.wasteTypes.forEach(type => routeRequiredTypes.add(type));
    });
    
    const requiredList = Array.from(routeRequiredTypes);
    // Verifica se o caminhão consegue levar PELO MENOS UM tipo de lixo requerido
    const isCompatible = truck.wasteTypes.some(type => requiredList.includes(type)); 

    if (!isCompatible) {
        return res.status(400).json({ error: "Caminhão incompatível com os resíduos da rota." });
    }

    // Validação de Disponibilidade
    const existing = await prisma.itinerary.findFirst({
        where: { truckId: Number(truckId), date: targetDate }
    });

    if (existing) {
        return res.status(409).json({ error: "Caminhão já ocupado nesta data." });
    }

    const itinerary = await prisma.itinerary.create({
        data: { truckId: Number(truckId), routeId: Number(routeId), date: targetDate }
    });
    res.json(itinerary);
});

app.patch('/itineraries/:id/status', async (req: Request, res: Response) => {
    const { id } = req.params;
    const { status } = req.body; // status pode ser 'IN_PROGRESS' ou 'COMPLETED'
    
    if (!['IN_PROGRESS', 'COMPLETED'].includes(status)) {
        return res.status(400).json({ error: "Status inválido." });
    }

    try {
        const itinerary = await prisma.itinerary.update({
            where: { id: parseInt(id) },
            data: { status }
        });
        res.json(itinerary);
    } catch (e) {
        res.status(500).json({ error: "Erro ao atualizar status." });
    }
});


// 7. CONSULTA GERAL / AGENDA
app.get('/schedule', async (req, res) => {
    const schedule = await prisma.itinerary.findMany({
        include: {
            truck: true,
            route: { include: { points: { include: { point: true } } } }
        },
        orderBy: { date: 'asc' }
    });
    res.json(schedule);
});


const PORT = 3000;
app.listen(PORT, () => {
    console.log(`>>> BACKEND RODANDO NA PORTA ${PORT} <<<`);
});